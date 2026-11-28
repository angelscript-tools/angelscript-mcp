import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { relPath, type Context } from "../context.js";
import { fromUri, type Location } from "../lsp/client.js";
import { guard, page, pagingNote, respond } from "../format/text.js";
import { ambiguousMessage, namePosition, notFoundMessage, resolveSymbol } from "../symbols/resolve.js";
import { READ_ONLY, lineText, responseFormat } from "./common.js";

export function registerFindReferences(server: McpServer, ctx: Context): void {
  server.registerTool(
    "angelscript_find_references",
    {
      title: "Find references",
      description:
        "List every place a symbol is used, grouped by file with the source line. Identify the symbol by name " +
        "('Player::Tick', 'Twice') or by 'path/to/file.as:LINE' when the name is ambiguous or overloaded. Use it before changing a signature.",
      inputSchema: {
        symbol: z.string().min(1).describe("Qualified name, bare name, or 'path/to/file.as:LINE'."),
        include_declaration: z.boolean().default(false).describe("Also list the declaration itself."),
        limit: z.number().int().min(1).max(200).default(50).describe("Maximum references to return."),
        offset: z.number().int().min(0).default(0).describe("References to skip, for paging."),
        response_format: responseFormat,
      },
      annotations: READ_ONLY,
    },
    ({ symbol, include_declaration, limit, offset, response_format }) =>
      guard(async () => {
        const { matches, suggestions } = await resolveSymbol(ctx, symbol);
        if (matches.length === 0) throw new Error(notFoundMessage(symbol, suggestions));
        if (matches.length > 1) throw new Error(ambiguousMessage(ctx, symbol, matches));
        const target = matches[0];
        const position = await namePosition(ctx, target);
        await ctx.client.sync(target.path);
        const locations =
          (await ctx.client.request<Location[] | null>("textDocument/references", {
            textDocument: { uri: target.uri },
            position,
            context: { includeDeclaration: include_declaration },
          })) ?? [];
        const references = [];
        for (const location of locations) {
          const file = fromUri(location.uri);
          references.push({
            path: relPath(ctx, file),
            line: location.range.start.line + 1,
            column: location.range.start.character + 1,
            text: await lineText(file, location.range.start.line),
            host: file.endsWith(".as.predefined"),
          });
        }
        references.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
        const shown = page(references, offset, limit);
        const files = new Set(references.map((r) => r.path)).size;
        const lines = [`${references.length} reference${references.length === 1 ? "" : "s"} to ${target.qualified} in ${files} file${files === 1 ? "" : "s"}:`];
        let current = "";
        for (const ref of shown.items) {
          if (ref.path !== current) {
            current = ref.path;
            lines.push(ref.path);
          }
          lines.push(`  L${ref.line}:${ref.column}  ${ref.text}`);
        }
        if (references.length === 0) lines.push("(none)");
        return respond(
          response_format,
          lines.join("\n") + pagingNote(references.length, shown.items.length, offset, shown.hasMore, shown.nextOffset),
          { symbol: target.qualified, total: references.length, has_more: shown.hasMore, next_offset: shown.nextOffset, references: shown.items },
          "Page with offset.",
        );
      }),
  );
}
