import { stat } from "node:fs/promises";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { listScripts, relPath, resolveInRoot, type Context } from "../context.js";
import type { Diagnostic } from "../lsp/client.js";
import { guard, page, pagingNote, respond } from "../format/text.js";
import { READ_ONLY, responseFormat } from "./common.js";

const SEVERITY = ["error", "warning", "info", "hint"] as const;
const PREFIX = /^\[(?:ERROR|WARN|INFO|HINT)[:\s]+([A-Z]\d+)\]\s*/;

interface Problem {
  path: string;
  line: number;
  column: number;
  severity: (typeof SEVERITY)[number];
  code: string;
  message: string;
}

function toProblem(ctx: Context, file: string, diagnostic: Diagnostic): Problem {
  const prefixed = PREFIX.exec(diagnostic.message);
  return {
    path: relPath(ctx, file),
    line: diagnostic.range.start.line + 1,
    column: diagnostic.range.start.character + 1,
    severity: SEVERITY[(diagnostic.severity ?? 1) - 1] ?? "error",
    code: prefixed?.[1] ?? String(diagnostic.code ?? ""),
    message: diagnostic.message.replace(PREFIX, ""),
  };
}

async function expand(ctx: Context, paths: string[] | undefined): Promise<string[]> {
  if (!paths || paths.length === 0) return listScripts(ctx, 300);
  const files: string[] = [];
  for (const entry of paths) {
    const absolute = resolveInRoot(ctx, entry);
    let info;
    try {
      info = await stat(absolute);
    } catch {
      throw new Error(`'${entry}' does not exist. Pass paths relative to the workspace root, such as 'scripts/main.as'.`);
    }
    if (info.isDirectory()) files.push(...(await listScripts({ ...ctx, root: absolute }, 300)));
    else files.push(absolute);
  }
  return [...new Set(files)];
}

export function registerCheck(server: McpServer, ctx: Context): void {
  server.registerTool(
    "angelscript_check",
    {
      title: "Check AngelScript files",
      description:
        "Compile-check .as files with the language server and list errors and warnings with 1-based line and column. " +
        "It reads the files from disk, so call it after you edit. Omit paths to check every script in the workspace. " +
        "The check knows the host API from the .as.predefined stubs, unlike the standalone CLI. Finish a task only when this reports no errors.",
      inputSchema: {
        paths: z
          .array(z.string())
          .optional()
          .describe("Files or folders relative to the workspace root. Omit to check the whole workspace."),
        min_severity: z
          .enum(["error", "warning", "info"])
          .default("warning")
          .describe("Lowest severity to report. 'error' shows only errors."),
        limit: z.number().int().min(1).max(500).default(100).describe("Maximum problems to return."),
        offset: z.number().int().min(0).default(0).describe("Problems to skip, for paging."),
        response_format: responseFormat,
      },
      annotations: READ_ONLY,
    },
    ({ paths, min_severity, limit, offset, response_format }) =>
      guard(async () => {
        const files = await expand(ctx, paths);
        if (files.length === 0) return respond(response_format, "No .as files found.", { files: 0, problems: [] }, "");
        const wanted = SEVERITY.indexOf(min_severity);
        const problems: Problem[] = [];
        for (const file of files) {
          const uri = await ctx.client.sync(file);
          for (const diagnostic of await ctx.client.diagnostics(uri)) {
            const problem = toProblem(ctx, file, diagnostic);
            if (SEVERITY.indexOf(problem.severity) <= wanted) problems.push(problem);
          }
        }
        problems.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line || a.column - b.column);
        const errors = problems.filter((p) => p.severity === "error").length;
        const warnings = problems.filter((p) => p.severity === "warning").length;
        const shown = page(problems, offset, limit);
        const summary = `${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"} in ${files.length} file${files.length === 1 ? "" : "s"}.`;
        const body =
          problems.length === 0
            ? `No problems found. ${summary}`
            : [
                summary,
                ...shown.items.map((p) => `${p.path}:${p.line}:${p.column}  ${p.severity}  ${p.code}  ${p.message}`),
              ].join("\n") + pagingNote(problems.length, shown.items.length, offset, shown.hasMore, shown.nextOffset);
        return respond(
          response_format,
          body,
          { files: files.length, errors, warnings, total: problems.length, has_more: shown.hasMore, next_offset: shown.nextOffset, problems: shown.items },
          "Pass paths to check fewer files, or min_severity='error'.",
        );
      }),
  );
}
