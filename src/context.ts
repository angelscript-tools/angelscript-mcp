import { readdir } from "node:fs/promises";
import path from "node:path";
import type { LspClient } from "./lsp/client.js";

/** Everything a tool needs: the language server and the workspace root. */
export interface Context {
  client: LspClient;
  /** Absolute, normalized workspace root. */
  root: string;
}

const SKIPPED_DIRECTORIES = new Set(["node_modules", ".git", "dist", "build", ".vscode"]);

/** Workspace-relative path with forward slashes. Paths outside the root stay absolute. */
export function relPath(ctx: Context, absPath: string): string {
  const relative = path.relative(ctx.root, absPath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return absPath.replaceAll("\\", "/");
  return relative.replaceAll("\\", "/");
}

/** Resolves a user path against the root. Throws when it escapes the root. */
export function resolveInRoot(ctx: Context, userPath: string): string {
  const absolute = path.resolve(ctx.root, userPath);
  const relative = path.relative(ctx.root, absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`path '${userPath}' is outside the workspace root. Use a path relative to the root, such as 'scripts/main.as'.`);
  }
  return absolute;
}

/** Lists the .as scripts under the root, skipping dependency and build folders. */
export async function listScripts(ctx: Context, limit = 500): Promise<string[]> {
  const found: string[] = [];
  const pending = [ctx.root];
  while (pending.length > 0 && found.length < limit) {
    const dir = pending.pop()!;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRECTORIES.has(entry.name)) pending.push(full);
      } else if (entry.name.endsWith(".as")) {
        found.push(full);
      }
    }
  }
  return found.sort();
}
