import { readFile } from "node:fs/promises";
import { fromUri, type Location, type Position, type Range } from "../lsp/client.js";
import { type Context, relPath, resolveInRoot } from "../context.js";

/** LSP SymbolKind ids mapped to the words an AngelScript developer expects. */
export const KIND_NAMES: Record<number, string> = {
  2: "namespace",
  3: "namespace",
  5: "class",
  6: "method",
  7: "property",
  8: "field",
  9: "constructor",
  10: "enum",
  11: "interface",
  12: "function",
  13: "variable",
  14: "constant",
  22: "enum value",
  23: "struct",
  26: "type parameter",
};

export interface SymbolInfo {
  name: string;
  container?: string;
  /** `Namespace::Class::name`, or just `name` for global symbols. */
  qualified: string;
  kind: string;
  kindId: number;
  uri: string;
  /** Absolute path of the declaring file. */
  path: string;
  /** Whole declaration, including its body. */
  range: Range;
  /** Range of the identifier itself, when known. */
  selection?: Range;
  /** Signature or type, when the outline provides one. */
  detail?: string;
  /** True when the symbol is declared in a `.as.predefined` host stub. */
  isHost: boolean;
}

interface RawSymbol {
  name: string;
  containerName?: string;
  kind: number;
  location: Location;
}

export interface DocumentSymbolNode {
  name: string;
  kind: number;
  detail?: string;
  range: Range;
  selectionRange: Range;
  children?: DocumentSymbolNode[];
}

function toInfo(raw: RawSymbol): SymbolInfo {
  const file = fromUri(raw.location.uri);
  return {
    name: raw.name,
    container: raw.containerName || undefined,
    qualified: raw.containerName ? `${raw.containerName}::${raw.name}` : raw.name,
    kind: KIND_NAMES[raw.kind] ?? "symbol",
    kindId: raw.kind,
    uri: raw.location.uri,
    path: file,
    range: raw.location.range,
    isHost: file.endsWith(".as.predefined"),
  };
}

export async function searchSymbols(ctx: Context, query: string): Promise<SymbolInfo[]> {
  const raw = await ctx.client.request<RawSymbol[] | null>("workspace/symbol", { query });
  return (raw ?? []).map(toInfo);
}

export async function outline(ctx: Context, absPath: string): Promise<DocumentSymbolNode[]> {
  const uri = await ctx.client.sync(absPath);
  const nodes = await ctx.client.request<DocumentSymbolNode[] | null>("textDocument/documentSymbol", {
    textDocument: { uri },
  });
  return nodes ?? [];
}

function flatten(nodes: DocumentSymbolNode[], into: DocumentSymbolNode[] = []): DocumentSymbolNode[] {
  for (const node of nodes) {
    into.push(node);
    if (node.children) flatten(node.children, into);
  }
  return into;
}

/** Fills `selection` and `detail` from the outline of each declaring file. */
export async function enrich(ctx: Context, symbols: SymbolInfo[]): Promise<void> {
  const byFile = new Map<string, SymbolInfo[]>();
  for (const symbol of symbols) {
    const list = byFile.get(symbol.path) ?? [];
    list.push(symbol);
    byFile.set(symbol.path, list);
  }
  for (const [file, list] of byFile) {
    let nodes: DocumentSymbolNode[];
    try {
      nodes = flatten(await outline(ctx, file));
    } catch {
      continue;
    }
    for (const symbol of list) {
      const node = nodes.find(
        (candidate) =>
          candidate.name === symbol.name &&
          candidate.range.start.line === symbol.range.start.line &&
          candidate.range.start.character === symbol.range.start.character,
      );
      if (node) {
        symbol.selection = node.selectionRange;
        symbol.detail = node.detail;
      }
    }
  }
}

/** Position of the identifier of a symbol, for hover, references and rename. */
export async function namePosition(ctx: Context, symbol: SymbolInfo): Promise<Position> {
  if (!symbol.selection) await enrich(ctx, [symbol]);
  if (symbol.selection) return symbol.selection.start;
  const lines = (await readFile(symbol.path, "utf8")).split(/\r?\n/);
  for (let line = symbol.range.start.line; line <= symbol.range.end.line && line < lines.length; line++) {
    const match = new RegExp(`\\b${symbol.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).exec(lines[line]);
    if (match) return { line, character: match.index };
  }
  return symbol.range.start;
}

function levenshtein(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
}

function isSubsequence(small: string, big: string): boolean {
  let at = 0;
  for (const char of big) if (char === small[at]) at++;
  return at === small.length;
}

/** How close a known name is to a misspelled one; lower is closer. */
function closeness(wanted: string, name: string): number {
  const lowered = name.toLowerCase();
  const direct = levenshtein(wanted, lowered);
  const prefix = levenshtein(wanted, lowered.slice(0, wanted.length + 1));
  const subsequence = wanted.length >= 3 && isSubsequence(wanted, lowered) ? 1 : Infinity;
  return Math.min(direct, prefix, subsequence) - (lowered.includes(wanted) ? 2 : 0);
}

/**
 * Closest known qualified names to a misspelled one.
 * With `hostOnly` only host API declarations are considered.
 */
export async function suggest(ctx: Context, wanted: string, hostOnly = false): Promise<string[]> {
  const last = (wanted.split("::").pop() ?? wanted).toLowerCase();
  const pool = new Map<string, SymbolInfo>();
  for (const query of [last.slice(0, 3), last, ""]) {
    for (const symbol of await searchSymbols(ctx, query)) {
      if (!hostOnly || symbol.isHost) pool.set(symbol.uri + symbol.qualified + symbol.range.start.line, symbol);
    }
  }
  const limit = Math.max(2, Math.floor(last.length / 3));
  return [...pool.values()]
    .map((symbol) => ({ qualified: symbol.qualified, score: closeness(last, symbol.name) }))
    .filter((entry) => entry.score <= limit)
    .sort((a, b) => a.score - b.score || a.qualified.localeCompare(b.qualified))
    .map((entry) => entry.qualified)
    .filter((value, index, all) => all.indexOf(value) === index)
    .slice(0, 5);
}

export interface Resolution {
  matches: SymbolInfo[];
  suggestions: string[];
}

const PATH_LINE = /^(.+\.as(?:\.predefined)?):(\d+)(?::(\d+))?$/;

/**
 * Resolves `Ns::Class::member`, a bare name, or `path:line` to declarations.
 * Several matches mean overloads or the same name in different scopes.
 */
export async function resolveSymbol(ctx: Context, input: string): Promise<Resolution> {
  const text = input.trim().replace(/^::/, "");
  const located = PATH_LINE.exec(text);
  if (located) {
    const file = resolveInRoot(ctx, located[1]);
    const line = Number(located[2]) - 1;
    const nodes = flatten(await outline(ctx, file)).filter((node) => node.range.start.line <= line && line <= node.range.end.line);
    nodes.sort((a, b) => b.range.start.line - a.range.start.line || a.range.end.line - b.range.end.line);
    const node = nodes[0];
    if (!node) return { matches: [], suggestions: [] };
    const uri = await ctx.client.sync(file);
    return {
      matches: [
        {
          name: node.name,
          qualified: node.name,
          kind: KIND_NAMES[node.kind] ?? "symbol",
          kindId: node.kind,
          uri,
          path: file,
          range: node.range,
          selection: node.selectionRange,
          detail: node.detail,
          isHost: file.endsWith(".as.predefined"),
        },
      ],
      suggestions: [],
    };
  }

  const segments = text.split("::").filter(Boolean);
  const last = segments[segments.length - 1] ?? text;
  const candidates = await searchSymbols(ctx, last);
  const suffix = segments.join("::");
  const lowered = suffix.toLowerCase();
  let matches = candidates.filter(
    (symbol) => symbol.name === last && (symbol.qualified === suffix || symbol.qualified.endsWith(`::${suffix}`)),
  );
  if (matches.length === 0) {
    matches = candidates.filter((symbol) => {
      const qualified = symbol.qualified.toLowerCase();
      return symbol.name.toLowerCase() === last.toLowerCase() && (qualified === lowered || qualified.endsWith(`::${lowered}`));
    });
  }
  const seen = new Set<string>();
  matches = matches.filter((symbol) => {
    const key = `${symbol.uri}:${symbol.range.start.line}:${symbol.range.start.character}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (matches.length === 0) return { matches, suggestions: await suggest(ctx, text) };
  await enrich(ctx, matches);
  return { matches, suggestions: [] };
}

/**
 * Turns an outline `detail` into a readable declaration: `void (int a)` for
 * `Tick` becomes `void Tick(int a)`, and `int` for `hits` becomes `int hits`.
 * Container kinds such as `class` return just the name.
 */
export function signature(name: string, detail?: string): string {
  if (!detail || /^(class|struct|interface|enum|namespace|mixin)$/.test(detail)) return name;
  const call = /^(.*?)\s*(\(.*)$/.exec(detail);
  if (call) return `${call[1]} ${name}${call[2]}`.trim();
  return `${detail} ${name}`;
}

/** One-line description used in listings and ambiguity messages. */
export function describeLine(ctx: Context, symbol: SymbolInfo): string {
  return `${relPath(ctx, symbol.path)}:${symbol.range.start.line + 1}  ${symbol.kind}  ${signature(symbol.qualified, symbol.detail)}`;
}

/** Builds the actionable message for a name that did not resolve. */
export function notFoundMessage(input: string, suggestions: string[]): string {
  const hint = suggestions.length > 0 ? ` Did you mean: ${suggestions.map((name) => `\`${name}\``).join(", ")}?` : "";
  return `No symbol matches '${input}'.${hint} Use a name such as \`Namespace::Class::member\`, or \`path/to/file.as:LINE\`. Try angelscript_find_symbol or angelscript_host_api to search.`;
}

/** Builds the message for a name that resolved to several declarations. */
export function ambiguousMessage(ctx: Context, input: string, matches: SymbolInfo[]): string {
  const lines = matches.slice(0, 15).map((symbol) => `- ${describeLine(ctx, symbol)}`);
  return `'${input}' matches ${matches.length} declarations. Pass \`path/to/file.as:LINE\` of the one you mean:\n${lines.join("\n")}`;
}
