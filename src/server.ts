import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Context } from "./context.js";
import { registerCheck } from "./tools/check.js";
import { registerDescribeSymbol } from "./tools/describeSymbol.js";
import { registerFileOutline } from "./tools/fileOutline.js";
import { registerFindReferences } from "./tools/findReferences.js";
import { registerFindSymbol } from "./tools/findSymbol.js";
import { registerHostApi } from "./tools/hostApi.js";
import { registerProjectInfo } from "./tools/projectInfo.js";
import { registerRenameSymbol } from "./tools/renameSymbol.js";

const INSTRUCTIONS = [
  "AngelScript language intelligence for .as scripts that run inside a host application (a game or app).",
  "Start with angelscript_project_info. Before calling any host function or type, look it up with angelscript_host_api; never invent one.",
  "Edit files with your own file tools, then run angelscript_check. These tools read files from disk and never write except angelscript_rename_symbol with apply=true.",
  "Name symbols as Namespace::Class::member. When a name is ambiguous, pass path/to/file.as:LINE.",
].join(" ");

/** Builds the MCP server with the eight AngelScript tools registered. */
export function createServer(ctx: Context, version: string): McpServer {
  const server = new McpServer({ name: "angelscript-mcp", version }, { instructions: INSTRUCTIONS });
  registerProjectInfo(server, ctx);
  registerCheck(server, ctx);
  registerHostApi(server, ctx);
  registerFindSymbol(server, ctx);
  registerFindReferences(server, ctx);
  registerFileOutline(server, ctx);
  registerDescribeSymbol(server, ctx);
  registerRenameSymbol(server, ctx);
  return server;
}
