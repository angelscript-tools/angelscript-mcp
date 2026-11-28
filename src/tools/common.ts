import { readFile } from "node:fs/promises";
import { z } from "zod";

export const responseFormat = z
  .enum(["markdown", "json"])
  .default("markdown")
  .describe("'markdown' (default) is compact text for reading. 'json' returns structured data.");

export const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

/** Source lines `first..last` (zero-based, inclusive) of a file, capped in length. */
export async function sourceLines(absPath: string, first: number, last: number, maxLines = 60): Promise<string> {
  const lines = (await readFile(absPath, "utf8")).split(/\r?\n/);
  const end = Math.min(last, first + maxLines - 1, lines.length - 1);
  const body = lines.slice(first, end + 1).join("\n");
  return end < last ? `${body}\n... (${last - end} more lines)` : body;
}

/** The trimmed text of one zero-based line, or an empty string. */
export async function lineText(absPath: string, line: number): Promise<string> {
  const lines = (await readFile(absPath, "utf8")).split(/\r?\n/);
  return (lines[line] ?? "").trim();
}
