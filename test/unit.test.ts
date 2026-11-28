import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadWorkspaceSettings } from "../src/config/settings.js";
import { MAX_RESULT_CHARS, page, truncate } from "../src/format/text.js";
import { checksumFor, releasePlatform } from "../src/lsp/binary.js";
import { applyEdits } from "../src/tools/renameSymbol.js";

describe("applyEdits", () => {
  const edit = (line: number, from: number, to: number, newText: string) => ({
    range: { start: { line, character: from }, end: { line, character: to } },
    newText,
  });

  it("applies several edits on one line from the end", () => {
    expect(applyEdits("aa bb aa", [edit(0, 0, 2, "xxx"), edit(0, 6, 8, "y")])).toBe("xxx bb y");
  });

  it("handles multi-line text and CRLF", () => {
    expect(applyEdits("one\r\ntwo\r\nthree", [edit(2, 0, 5, "3")])).toBe("one\r\ntwo\r\n3");
  });
});

describe("settings", () => {
  it("nests dotted angelscript keys and expands ${workspaceFolder}", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "asmcp-set-"));
    await mkdir(path.join(root, ".vscode"));
    await writeFile(
      path.join(root, ".vscode", "settings.json"),
      `{
        // comments are allowed in settings.json
        "angelscript.predefined.active": "\${workspaceFolder}/api/game.as.predefined",
        "angelscript.modules": [{ "name": "M", "entry": "\${workspaceFolder}/a.as" }],
        "editor.tabSize": 4
      }`,
    );
    const settings = (await loadWorkspaceSettings(root)) as Record<string, any>;
    const slashed = root.replaceAll("\\", "/");
    expect(settings.predefined.active).toBe(`${slashed}/api/game.as.predefined`);
    expect(settings.modules[0].entry).toBe(`${slashed}/a.as`);
    expect(settings["editor.tabSize"]).toBeUndefined();
  });

  it("returns an empty object without a settings file", async () => {
    expect(await loadWorkspaceSettings(await mkdtemp(path.join(os.tmpdir(), "asmcp-none-")))).toEqual({});
  });
});

describe("output helpers", () => {
  it("truncates at a line boundary and says how to narrow", () => {
    const text = Array.from({ length: 5000 }, (_, i) => `line ${i}`).join("\n");
    const out = truncate(text, "Narrow it.");
    expect(out.length).toBeLessThan(MAX_RESULT_CHARS + 200);
    expect(out).toContain("Narrow it.");
    expect(out.split("\n").slice(-3, -2)[0]).toMatch(/^line \d+$|^$/);
  });

  it("leaves short text alone", () => {
    expect(truncate("short", "x")).toBe("short");
  });

  it("pages with a next offset", () => {
    const result = page([1, 2, 3, 4, 5], 2, 2);
    expect(result).toEqual({ items: [3, 4], hasMore: true, nextOffset: 4 });
    expect(page([1, 2, 3], 2, 5).hasMore).toBe(false);
  });
});

describe("releasePlatform", () => {
  it("maps node platforms to release names", () => {
    expect(releasePlatform("win32", "x64")).toBe("windows-x64");
    expect(releasePlatform("win32", "ia32")).toBe("windows-x86");
    expect(releasePlatform("linux", "ia32")).toBe("linux-x86");
    expect(releasePlatform("darwin", "arm64")).toBe("macos-arm64");
    expect(releasePlatform("linux", "arm64")).toBeUndefined();
  });
});

describe("checksumFor", () => {
  const hash = "a".repeat(64);
  const other = "b".repeat(64);

  it("reads text and binary mode sha256sum lines", () => {
    expect(checksumFor(`${hash}  tool.zip\n${other} *tool.tar.gz\n`, "tool.zip")).toBe(hash);
    expect(checksumFor(`${hash}  tool.zip\r\n${other} *tool.tar.gz\r\n`, "tool.tar.gz")).toBe(other);
  });

  it("does not match a name that merely ends the same way", () => {
    expect(checksumFor(`${hash}  big-tool.zip\n`, "tool.zip")).toBeUndefined();
  });

  it("returns undefined for a missing asset or garbage", () => {
    expect(checksumFor("not a checksum file", "tool.zip")).toBeUndefined();
  });
});
