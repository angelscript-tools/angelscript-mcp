import { existsSync } from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

/** The angel_lsp used by the integration tests: ANGELSCRIPT_LSP_PATH, or none. */
export const LSP_PATH = process.env.ANGELSCRIPT_LSP_PATH && existsSync(process.env.ANGELSCRIPT_LSP_PATH) ? process.env.ANGELSCRIPT_LSP_PATH : undefined;

export interface ToolText {
  text: string;
  isError: boolean;
  structured?: Record<string, unknown>;
}

/** Starts the built server over stdio and returns a typed caller. */
export async function startServer(root: string): Promise<{ call: (name: string, args?: Record<string, unknown>) => Promise<ToolText>; client: Client; close: () => Promise<void> }> {
  const entry = path.resolve(import.meta.dirname, "..", "dist", "index.js");
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry, "--root", root, "--lsp-path", LSP_PATH!],
    stderr: "pipe",
  });
  const client = new Client({ name: "asmcp-test", version: "0.0.0" });
  await client.connect(transport);
  return {
    client,
    close: () => client.close(),
    call: async (name, args = {}) => {
      const result = await client.callTool({ name, arguments: args });
      const content = result.content as { type: string; text: string }[];
      return {
        text: content.map((part) => part.text).join("\n"),
        isError: result.isError === true,
        structured: result.structuredContent as Record<string, unknown> | undefined,
      };
    },
  };
}
