import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { relPath, type Context } from "../context.js";
import { guard, page, pagingNote, respond } from "../format/text.js";
import { describeLine, enrich, notFoundMessage, searchSymbols, suggest, type SymbolInfo } from "../symbols/resolve.js";
import { READ_ONLY, responseFormat, sourceLines } from "./common.js";

export function registerFindSymbol(server: McpServer, ctx: Context): void {
  server.registerTool(
    "angelscript_find_symbol",
    {
      title: "Find a symbol",
      description:
        "Find classes, functions, methods, fields and enums by name across the workspace scripts and the host stubs. " +
        "Accepts a name or part of one ('Tick'), or a qualified path ('Player::Tick'). Returns where each is declared with its signature. " +
        "Set include_body to read the source of script declarations. Prefer this to grepping when you know a symbol name.",
      inputSchema: {
        name_path: z.string().min(1).describe("Symbol name or qualified path such as 'Namespace::Class::method'."),
        kinds: z
          .array(z.enum(["class", "struct", "interface", "enum", "function", "method", "field", "variable", "namespace"]))
          .optional()
          .describe("Keep only these kinds of symbol."),
        include_body: z.boolean().default(false).describe("Include the source of each script declaration (host stubs are skipped)."),
        scope: z.enum(["all", "scripts", "host"]).default("all").describe("'scripts' excludes the host stubs, 'host' only searches them."),
        limit: z.number().int().min(1).max(50).default(20).describe("Maximum symbols to return."),
        offset: z.number().int().min(0).default(0).describe("Symbols to skip, for paging."),
        response_format: responseFormat,
      },
      annotations: READ_ONLY,
    },
    ({ name_path, kinds, include_body, scope, limit, offset, response_format }) =>
      guard(async () => {
        const segments = name_path.trim().replace(/^::/, "").split("::").filter(Boolean);
        const last = segments[segments.length - 1] ?? name_path;
        const prefix = segments.slice(0, -1).join("::").toLowerCase();
        const needle = last.toLowerCase();
        let found = (await searchSymbols(ctx, last)).filter((symbol) => symbol.name.toLowerCase().includes(needle));
        if (prefix) found = found.filter((symbol) => (symbol.container ?? "").toLowerCase().endsWith(prefix));
        if (kinds) found = found.filter((symbol) => kinds.includes(symbol.kind as never));
        if (scope === "scripts") found = found.filter((symbol) => !symbol.isHost);
        if (scope === "host") found = found.filter((symbol) => symbol.isHost);
        if (found.length === 0) throw new Error(notFoundMessage(name_path, await suggest(ctx, name_path)));
        const rank = (symbol: SymbolInfo) =>
          (symbol.isHost ? 3 : 0) + (symbol.name.toLowerCase() === needle ? 0 : symbol.name.toLowerCase().startsWith(needle) ? 1 : 2);
        found.sort((a, b) => rank(a) - rank(b) || a.qualified.localeCompare(b.qualified));
        const shown = page(found, offset, limit);
        await enrich(ctx, shown.items);
        const lines: string[] = [];
        const data = [];
        for (const symbol of shown.items) {
          let body: string | undefined;
          if (include_body && !symbol.isHost) body = await sourceLines(symbol.path, symbol.range.start.line, symbol.range.end.line);
          lines.push(describeLine(ctx, symbol));
          if (body) lines.push("```angelscript", body, "```");
          data.push({
            qualified: symbol.qualified,
            kind: symbol.kind,
            detail: symbol.detail,
            file: relPath(ctx, symbol.path),
            line: symbol.range.start.line + 1,
            end_line: symbol.range.end.line + 1,
            host: symbol.isHost,
            body,
          });
        }
        return respond(
          response_format,
          lines.join("\n") + pagingNote(found.length, shown.items.length, offset, shown.hasMore, shown.nextOffset),
          { total: found.length, has_more: shown.hasMore, next_offset: shown.nextOffset, symbols: data },
          "Use kinds, scope or a qualified name_path, and leave include_body off.",
        );
      }),
  );
}
