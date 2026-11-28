import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "jsonc-parser";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function substitute(value: Json, root: string): Json {
  if (typeof value === "string") {
    return value.replaceAll("${workspaceFolder}", root.replaceAll("\\", "/"));
  }
  if (Array.isArray(value)) return value.map((item) => substitute(item, root));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, substitute(item, root)]));
  }
  return value;
}

function assign(target: Record<string, Json>, dotted: string[], value: Json): void {
  let cursor = target;
  for (const part of dotted.slice(0, -1)) {
    const next = cursor[part];
    if (next && typeof next === "object" && !Array.isArray(next)) {
      cursor = next;
    } else {
      const created: Record<string, Json> = {};
      cursor[part] = created;
      cursor = created;
    }
  }
  cursor[dotted[dotted.length - 1]] = value;
}

/**
 * Reads the `angelscript.*` keys of `.vscode/settings.json` into the nested
 * object that angel_lsp expects in workspace/didChangeConfiguration.
 * Returns an empty object when the file does not exist.
 */
export async function loadWorkspaceSettings(root: string): Promise<Record<string, Json>> {
  let text: string;
  try {
    text = await readFile(path.join(root, ".vscode", "settings.json"), "utf8");
  } catch {
    return {};
  }
  const raw = parse(text) as Record<string, Json> | undefined;
  const nested: Record<string, Json> = {};
  for (const [key, value] of Object.entries(raw ?? {})) {
    if (!key.startsWith("angelscript.")) continue;
    assign(nested, key.slice("angelscript.".length).split("."), substitute(value, root));
  }
  return nested;
}
