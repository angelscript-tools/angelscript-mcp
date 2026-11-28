import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { listScripts, type Context } from "../context.js";
import { guard, respond } from "../format/text.js";
import { READ_ONLY, responseFormat } from "./common.js";

interface WorkspaceInfo {
  root: string;
  activePredefined: string[];
  moduleEntryPoint: string | null;
  rulesFile: string | null;
  includeRoots: string[];
  modules: { name: string; entry: string | null; folder: string | null }[];
  warnings: { code: string; message: string; ask?: string }[];
}

interface EngineRules {
  engine: { version: string; source: string; declared: boolean };
  noHandleTypes: string[];
  storageRules: unknown[];
  callRules: unknown[];
  engineProperties: Record<string, unknown>;
}

export function registerProjectInfo(server: McpServer, ctx: Context): void {
  server.registerTool(
    "angelscript_project_info",
    {
      title: "AngelScript project info",
      description:
        "Describe the AngelScript workspace: engine version, host API stub files, module entry points, include roots, rules file and setup warnings. " +
        "Call this first in a project, before writing code. If a warning is returned and your task depends on the missing information, ask the user the question it carries instead of guessing; otherwise continue and mention the gap in your report.",
      inputSchema: {
        detail: z
          .enum(["summary", "full"])
          .default("summary")
          .describe("'full' adds the engine rules in effect: engine properties, types without handles, storage and call rules."),
        response_format: responseFormat,
      },
      annotations: READ_ONLY,
    },
    ({ detail, response_format }) =>
      guard(async () => {
        const info = await ctx.client.request<WorkspaceInfo>("angelscript/workspaceInfo", {});
        const rules = await ctx.client.request<EngineRules>("angelscript/engineRules", {});
        const scripts = await listScripts(ctx);
        const engine = `${rules.engine.version} (${rules.engine.declared ? rules.engine.source : "assumed, not declared by a rules file"})`;
        const lines = [
          `Workspace: ${info.root}`,
          `AngelScript engine: ${engine}`,
          `Host API stubs: ${info.activePredefined.length > 0 ? info.activePredefined.join(", ") : "none"}`,
          `Rules file: ${info.rulesFile ?? "none"}`,
          `Module entry point: ${info.moduleEntryPoint ?? "none"}`,
          `Modules: ${info.modules.length > 0 ? info.modules.map((m) => `${m.name} (${m.entry ?? m.folder ?? "?"})`).join(", ") : "none"}`,
          `Include roots: ${info.includeRoots.length > 0 ? info.includeRoots.join(", ") : "none"}`,
          `Scripts: ${scripts.length} .as file${scripts.length === 1 ? "" : "s"}`,
        ];
        if (detail === "full") {
          lines.push(
            `Engine properties: ${Object.keys(rules.engineProperties).length > 0 ? JSON.stringify(rules.engineProperties) : "defaults"}`,
            `Types without handles: ${rules.noHandleTypes.length > 0 ? rules.noHandleTypes.join(", ") : "none"}`,
            `Storage rules: ${rules.storageRules.length}, call rules: ${rules.callRules.length}`,
          );
        }
        if (info.warnings.length > 0) {
          lines.push("", "Warnings:");
          for (const warning of info.warnings) {
            lines.push(`- [${warning.code}] ${warning.message}`);
            if (warning.ask) lines.push(`  Ask the user only if your task depends on this. Otherwise continue with the defaults and mention the gap in your report. Question: ${warning.ask}`);
          }
        }
        lines.push(
          "",
          "Next: edit scripts with your own file tools, then call angelscript_check. Use angelscript_host_api before calling any host function.",
        );
        return respond(
          response_format,
          lines.join("\n"),
          { workspace: info, engine: rules.engine, scripts: scripts.length, ...(detail === "full" ? { rules } : {}) },
          "Request detail='summary'.",
        );
      }),
  );
}
