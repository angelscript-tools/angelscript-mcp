import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { relPath, resolveInRoot, type Context } from "../context.js";
import { guard, respond } from "../format/text.js";
import { KIND_NAMES, outline, signature, type DocumentSymbolNode } from "../symbols/resolve.js";
import { READ_ONLY, responseFormat } from "./common.js";

interface OutlineEntry {
  name: string;
  kind: string;
  detail?: string;
  line: number;
  end_line: number;
  children?: OutlineEntry[];
}

function convert(nodes: DocumentSymbolNode[], depth: number): OutlineEntry[] {
  return nodes.map((node) => ({
    name: node.name,
    kind: KIND_NAMES[node.kind] ?? "symbol",
    detail: node.detail,
    line: node.range.start.line + 1,
    end_line: node.range.end.line + 1,
    children: depth > 1 && node.children ? convert(node.children, depth - 1) : undefined,
  }));
}

function render(entries: OutlineEntry[], indent = ""): string[] {
  return entries.flatMap((entry) => [
    `${indent}${entry.kind} ${signature(entry.name, entry.detail)}  (L${entry.line}-${entry.end_line})`,
    ...(entry.children ? render(entry.children, `${indent}  `) : []),
  ]);
}

export function registerFileOutline(server: McpServer, ctx: Context): void {
  server.registerTool(
    "angelscript_file_outline",
    {
      title: "Outline a file",
      description:
        "List the classes, functions, methods and fields declared in one .as file, with signatures and line ranges. " +
        "Read this instead of the whole file when you only need its structure.",
      inputSchema: {
        path: z.string().min(1).describe("File relative to the workspace root, such as 'scripts/main.as'."),
        depth: z.number().int().min(1).max(5).default(2).describe("How many levels of nesting to show."),
        response_format: responseFormat,
      },
      annotations: READ_ONLY,
    },
    ({ path, depth, response_format }) =>
      guard(async () => {
        const absolute = resolveInRoot(ctx, path);
        const entries = convert(await outline(ctx, absolute), depth);
        const text = entries.length > 0 ? render(entries).join("\n") : "No declarations found in this file.";
        return respond(response_format, `${relPath(ctx, absolute)}\n${text}`, { path: relPath(ctx, absolute), symbols: entries }, "Lower depth.");
      }),
  );
}
