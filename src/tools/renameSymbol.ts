import { readFile, writeFile } from "node:fs/promises";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { relPath, type Context } from "../context.js";
import { fromUri, type Position, type Range } from "../lsp/client.js";
import { guard, respond } from "../format/text.js";
import { ambiguousMessage, namePosition, notFoundMessage, resolveSymbol } from "../symbols/resolve.js";
import { responseFormat } from "./common.js";

interface TextEdit {
  range: Range;
  newText: string;
}

interface WorkspaceEdit {
  changes?: Record<string, TextEdit[]>;
  documentChanges?: { textDocument: { uri: string }; edits: TextEdit[] }[];
}

function offsetAt(text: string, position: Position): number {
  let offset = 0;
  for (let line = 0; line < position.line; line++) {
    const next = text.indexOf("\n", offset);
    if (next < 0) return text.length;
    offset = next + 1;
  }
  return Math.min(offset + position.character, text.length);
}

/** Applies LSP text edits, last first so earlier offsets stay valid. */
export function applyEdits(text: string, edits: TextEdit[]): string {
  const ordered = [...edits].sort(
    (a, b) => b.range.start.line - a.range.start.line || b.range.start.character - a.range.start.character,
  );
  let result = text;
  for (const edit of ordered) {
    result = result.slice(0, offsetAt(result, edit.range.start)) + edit.newText + result.slice(offsetAt(result, edit.range.end));
  }
  return result;
}

function collect(edit: WorkspaceEdit): Map<string, TextEdit[]> {
  const byUri = new Map<string, TextEdit[]>();
  for (const [uri, edits] of Object.entries(edit.changes ?? {})) byUri.set(uri, edits);
  for (const change of edit.documentChanges ?? []) byUri.set(change.textDocument.uri, change.edits);
  return byUri;
}

export function registerRenameSymbol(server: McpServer, ctx: Context): void {
  server.registerTool(
    "angelscript_rename_symbol",
    {
      title: "Rename a symbol",
      description:
        "Rename a script class, function, method or field everywhere it is used. By default this only previews the edits (apply=false). " +
        "Set apply=true to write the files. Host API names cannot be renamed. Run angelscript_check afterwards.",
      inputSchema: {
        symbol: z.string().min(1).describe("Qualified name, bare name, or 'path/to/file.as:LINE'."),
        new_name: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "must be a valid identifier").describe("The new identifier."),
        apply: z.boolean().default(false).describe("false previews the edits, true writes them to disk."),
        response_format: responseFormat,
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    ({ symbol, new_name, apply, response_format }) =>
      guard(async () => {
        const { matches, suggestions } = await resolveSymbol(ctx, symbol);
        if (matches.length === 0) throw new Error(notFoundMessage(symbol, suggestions));
        if (matches.length > 1) throw new Error(ambiguousMessage(ctx, symbol, matches));
        const target = matches[0];
        if (target.isHost) throw new Error(`${target.qualified} belongs to the host API and cannot be renamed from scripts.`);
        const position = await namePosition(ctx, target);
        await ctx.client.sync(target.path);
        const edit = await ctx.client.request<WorkspaceEdit | null>("textDocument/rename", {
          textDocument: { uri: target.uri },
          position,
          newName: new_name,
        });
        const byUri = edit ? collect(edit) : new Map<string, TextEdit[]>();
        if (byUri.size === 0) throw new Error(`The language server returned no edits for ${target.qualified}.`);
        const changes = [];
        for (const [uri, edits] of byUri) {
          const file = fromUri(uri);
          if (file.endsWith(".as.predefined")) throw new Error(`Renaming ${target.qualified} would edit a host stub (${relPath(ctx, file)}).`);
          const original = await readFile(file, "utf8");
          const lines = original.split(/\r?\n/);
          for (const e of edits) {
            changes.push({
              path: relPath(ctx, file),
              line: e.range.start.line + 1,
              before: (lines[e.range.start.line] ?? "").trim(),
            });
          }
          if (apply) await writeFile(file, applyEdits(original, edits), "utf8");
        }
        changes.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
        const header = apply
          ? `Renamed ${target.qualified} to ${new_name}: ${changes.length} edits in ${byUri.size} files. Run angelscript_check next.`
          : `Preview only. Renaming ${target.qualified} to ${new_name} would make ${changes.length} edits in ${byUri.size} files. Call again with apply=true to write them.`;
        const text = [header, ...changes.map((c) => `${c.path}:${c.line}  ${c.before}`)].join("\n");
        return respond(response_format, text, { applied: apply, symbol: target.qualified, new_name, edits: changes.length, files: byUri.size, changes }, "Preview a narrower symbol.");
      }),
  );
}
