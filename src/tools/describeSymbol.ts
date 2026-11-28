import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { relPath, type Context } from "../context.js";
import { guard, respond } from "../format/text.js";
import { namePosition, notFoundMessage, resolveSymbol } from "../symbols/resolve.js";
import { READ_ONLY, responseFormat } from "./common.js";

interface Hover {
  contents: string | { kind?: string; value: string } | (string | { value: string })[];
}

function hoverText(hover: Hover | null): string {
  if (!hover) return "";
  const contents = hover.contents;
  if (typeof contents === "string") return contents;
  if (Array.isArray(contents)) return contents.map((part) => (typeof part === "string" ? part : part.value)).join("\n\n");
  return contents.value;
}

export function registerDescribeSymbol(server: McpServer, ctx: Context): void {
  server.registerTool(
    "angelscript_describe_symbol",
    {
      title: "Describe a symbol",
      description:
        "Show the signature, type and documentation of a symbol, and where it is declared. Works for script symbols and host API names. " +
        "Use it to confirm how to call a function or what a field's type is. Overloads are all shown.",
      inputSchema: {
        symbol: z.string().min(1).describe("Qualified name, bare name, or 'path/to/file.as:LINE'."),
        response_format: responseFormat,
      },
      annotations: READ_ONLY,
    },
    ({ symbol, response_format }) =>
      guard(async () => {
        const { matches, suggestions } = await resolveSymbol(ctx, symbol);
        if (matches.length === 0) throw new Error(notFoundMessage(symbol, suggestions));
        const entries = [];
        for (const match of matches.slice(0, 8)) {
          const position = await namePosition(ctx, match);
          await ctx.client.sync(match.path);
          const hover = await ctx.client.request<Hover | null>("textDocument/hover", {
            textDocument: { uri: match.uri },
            position,
          });
          entries.push({
            qualified: match.qualified,
            kind: match.kind,
            host: match.isHost,
            file: relPath(ctx, match.path),
            line: match.range.start.line + 1,
            description: hoverText(hover) || `${match.kind} ${match.qualified}${match.detail ? ` ${match.detail}` : ""}`,
          });
        }
        const text = entries
          .map((entry) => `${entry.description}\n${entry.kind}${entry.host ? " (host API)" : ""} declared in ${entry.file}:${entry.line}`)
          .join("\n\n");
        return respond(response_format, text, { symbols: entries }, "Describe fewer symbols.");
      }),
  );
}
