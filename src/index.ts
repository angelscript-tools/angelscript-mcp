#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadWorkspaceSettings } from "./config/settings.js";
import { LspClient } from "./lsp/client.js";
import { resolveBinary } from "./lsp/binary.js";
import { createServer } from "./server.js";

/**
 * The root as the language server sees it: Windows short names (RUNNER~1) expanded, links resolved.
 * Module paths only match the root when both spell it the same way.
 */
function canonicalRoot(root: string): string {
  try {
    return realpathSync.native(root);
  } catch {
    return root;
  }
}

const HELP = `angelscript-mcp - MCP server for AngelScript (.as) projects

Usage: angelscript-mcp [options]

Options:
  --root <dir>          Workspace root (default: current directory)
  --lsp-path <file>     angel_lsp executable (default: ANGELSCRIPT_LSP_PATH, PATH, then a checked download)
  --predefined <file>   Host API stub (.as.predefined) to use instead of the one in .vscode/settings.json
  --rules-file <file>   Engine rules file to use instead of the one in .vscode/settings.json
  --version             Print the version
  --help                Show this help

The server reads angelscript.* keys from <root>/.vscode/settings.json. It speaks MCP over stdio; logs go to stderr.`;

const VALUE_OPTIONS = new Set(["root", "lsp-path", "predefined", "rules-file"]);

function parseArgs(argv: string[]): Record<string, string | boolean> {
  const values: Record<string, string | boolean> = {};
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (!arg.startsWith("--")) throw new Error(`unexpected argument '${arg}'. Run with --help.`);
    const key = arg.slice(2);
    if (key === "help" || key === "version") {
      values[key] = true;
    } else if (!VALUE_OPTIONS.has(key)) {
      throw new Error(`unknown option '${arg}'. Run with --help.`);
    } else {
      const value = argv[++index];
      if (value === undefined) throw new Error(`--${key} needs a value`);
      values[key] = value;
    }
  }
  return values;
}

async function main(): Promise<void> {
  const packageUrl = new URL("../package.json", import.meta.url);
  const manifest = JSON.parse(await readFile(packageUrl, "utf8")) as { version: string; angelLspVersion: string };
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
    return;
  }
  if (args.version) {
    console.log(manifest.version);
    return;
  }
  const log = (message: string): void => console.error(`angelscript-mcp: ${message}`);
  const root = canonicalRoot(path.resolve(typeof args.root === "string" ? args.root : process.cwd()));
  const settings = (await loadWorkspaceSettings(root)) as Record<string, unknown>;
  if (typeof args.predefined === "string") {
    settings.predefined = { ...(settings.predefined as object | undefined), active: path.resolve(args["predefined"]) };
  }
  if (typeof args["rules-file"] === "string") settings.rulesFile = path.resolve(args["rules-file"]);

  const command = await resolveBinary({
    explicit: typeof args["lsp-path"] === "string" ? args["lsp-path"] : undefined,
    version: manifest.angelLspVersion,
    log,
  });
  const client = new LspClient({ command, root, settings, log });
  await client.start();
  const server = createServer({ client, root }, manifest.version);
  const shutdown = async (): Promise<void> => {
    await client.dispose();
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  process.stdin.once("end", shutdown);
  await server.connect(new StdioServerTransport());
  log(`ready, root ${root}`);
}

main().catch((error: unknown) => {
  console.error(`angelscript-mcp: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
