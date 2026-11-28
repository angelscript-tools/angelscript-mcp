import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/** Largest text a single tool result may carry, in characters. */
export const MAX_RESULT_CHARS = 20_000;

export type ResponseFormat = "markdown" | "json";

/** Cuts text at a line boundary and tells the agent how to narrow the query. */
export function truncate(text: string, hint: string): string {
  if (text.length <= MAX_RESULT_CHARS) return text;
  const cut = text.lastIndexOf("\n", MAX_RESULT_CHARS);
  const kept = text.slice(0, cut > 0 ? cut : MAX_RESULT_CHARS);
  return `${kept}\n\n[output truncated at ${MAX_RESULT_CHARS} characters. ${hint}]`;
}

/** Builds a successful result: Markdown text, or JSON text plus structuredContent. */
export function respond(
  format: ResponseFormat,
  markdown: string,
  data: Record<string, unknown>,
  hint: string,
): CallToolResult {
  if (format === "json") {
    return {
      content: [{ type: "text", text: truncate(JSON.stringify(data), hint) }],
      structuredContent: data,
    };
  }
  return { content: [{ type: "text", text: truncate(markdown, hint) }] };
}

/** Builds an error result the agent can act on. */
export function fail(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

/** Runs a tool body and converts thrown errors into actionable error results. */
export async function guard(body: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await body();
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

/** Splits a page of results and reports whether more remain. */
export function page<T>(items: T[], offset: number, limit: number): { items: T[]; hasMore: boolean; nextOffset: number } {
  const slice = items.slice(offset, offset + limit);
  const nextOffset = offset + slice.length;
  return { items: slice, hasMore: nextOffset < items.length, nextOffset };
}

export function pagingNote(total: number, shown: number, offset: number, hasMore: boolean, nextOffset: number): string {
  if (!hasMore) return "";
  return `\nShowing ${shown} of ${total} (from ${offset + 1}). Call again with offset=${nextOffset} for more, or narrow the query.`;
}
