import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { relPath, type Context } from "../context.js";
import { guard, page, pagingNote, respond } from "../format/text.js";
import { enrich, outline, searchSymbols, signature, suggest, type SymbolInfo } from "../symbols/resolve.js";
import { READ_ONLY, responseFormat } from "./common.js";

const KIND_GROUPS: Record<string, string[]> = {
  type: ["class", "struct", "interface"],
  function: ["function", "method", "constructor"],
  enum: ["enum", "enum value"],
  property: ["field", "property", "variable", "constant"],
  namespace: ["namespace"],
};

interface LookupMatch {
  declaration: string;
  qualifiedName: string;
  line: number;
  documentation?: string;
}

export function registerHostApi(server: McpServer, ctx: Context): void {
  server.registerTool(
    "angelscript_host_api",
    {
      title: "Look up the host API",
      description:
        "Search the functions, types, methods and enums the host application registers, read from the .as.predefined stubs. " +
        "Use it before calling any host function or type so you never invent an API. The query is a name or part of one, " +
        "such as 'Spawn' or 'Game::Player'. Results show the exact declaration and its documentation; for a type, its members.",
      inputSchema: {
        query: z.string().min(1).describe("Name or part of a name, optionally qualified with '::'."),
        kind: z
          .enum(["any", "type", "function", "enum", "property", "namespace"])
          .default("any")
          .describe("Restrict results to one kind of declaration."),
        limit: z.number().int().min(1).max(50).default(10).describe("Maximum declarations to return."),
        offset: z.number().int().min(0).default(0).describe("Declarations to skip, for paging."),
        response_format: responseFormat,
      },
      annotations: READ_ONLY,
    },
    ({ query, kind, limit, offset, response_format }) =>
      guard(async () => {
        const segments = query.split("::").filter(Boolean);
        const last = segments[segments.length - 1] ?? query;
        const scope = segments.slice(0, -1).join("::").toLowerCase();
        let found = (await searchSymbols(ctx, last)).filter((symbol) => symbol.isHost);
        found = found.filter((symbol) => symbol.name.toLowerCase().includes(last.toLowerCase()));
        if (scope) found = found.filter((symbol) => symbol.qualified.toLowerCase().includes(scope));
        if (kind !== "any") found = found.filter((symbol) => KIND_GROUPS[kind].includes(symbol.kind));
        const needle = last.toLowerCase();
        found.sort((a, b) => {
          const rank = (s: SymbolInfo) => (s.name.toLowerCase() === needle ? 0 : s.name.toLowerCase().startsWith(needle) ? 1 : 2);
          return rank(a) - rank(b) || a.qualified.localeCompare(b.qualified);
        });
        if (found.length === 0) {
          const suggestions = await suggest(ctx, query, true);
          const hint = suggestions.length > 0 ? ` Did you mean: ${suggestions.map((s) => `\`${s}\``).join(", ")}?` : "";
          throw new Error(
            `The host API has no declaration matching '${query}'.${hint} If the project has no .as.predefined stub, angelscript_project_info says so. Do not invent the function; ask the user.`,
          );
        }
        const shown = page(found, offset, limit);
        await enrich(ctx, shown.items);
        const entries = [];
        for (const symbol of shown.items) {
          const lookup = await ctx.client.request<{ matches: LookupMatch[] }>("angelscript/predefinedLookup", {
            name: symbol.qualified,
            limit: 20,
          });
          const match = lookup.matches.find((m) => m.line === symbol.range.start.line) ?? lookup.matches[0];
          let members: string[] | undefined;
          if (KIND_GROUPS.type.includes(symbol.kind) || symbol.kind === "enum") {
            const nodes = await outline(ctx, symbol.path);
            const node = nodes.find((n) => n.name === symbol.name && n.range.start.line === symbol.range.start.line);
            members = (node?.children ?? []).slice(0, 40).map((child) => signature(child.name, child.detail));
          }
          entries.push({
            qualified: symbol.qualified,
            kind: symbol.kind,
            declaration: match?.declaration ?? signature(symbol.qualified, symbol.detail),
            documentation: match?.documentation ?? "",
            file: relPath(ctx, symbol.path),
            line: symbol.range.start.line + 1,
            members,
          });
        }
        const text = entries
          .map((entry) =>
            [
              entry.declaration.startsWith(entry.kind) ? entry.declaration : `${entry.kind}  ${entry.declaration}`,
              entry.documentation ? `  ${entry.documentation}` : "",
              `  declared in ${entry.file}:${entry.line}`,
              entry.members && entry.members.length > 0 ? `  members:\n${entry.members.map((m) => `    ${m}`).join("\n")}` : "",
            ]
              .filter(Boolean)
              .join("\n"),
          )
          .join("\n\n");
        return respond(
          response_format,
          text + pagingNote(found.length, entries.length, offset, shown.hasMore, shown.nextOffset),
          { total: found.length, has_more: shown.hasMore, next_offset: shown.nextOffset, declarations: entries },
          "Use a more specific query or kind.",
        );
      }),
  );
}
