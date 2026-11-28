import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const entry = path.resolve(import.meta.dirname, "..", "dist", "index.js");
const run = (...args: string[]) => spawnSync(process.execPath, [entry, ...args], { encoding: "utf8", timeout: 20_000 });

describe("command line", () => {
  it("prints the version", () => {
    const result = run("--version");
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("prints help with every option", () => {
    const result = run("--help");
    expect(result.status).toBe(0);
    for (const option of ["--root", "--lsp-path", "--predefined", "--rules-file"]) expect(result.stdout).toContain(option);
  });

  it("rejects an unknown argument and writes only to stderr", () => {
    const result = run("--bogus");
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("unknown option");
  });

  it("explains a missing angel_lsp executable", () => {
    const result = run("--lsp-path", path.join(import.meta.dirname, "does-not-exist"));
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("angel_lsp not found");
  });

  it("needs a value for an option", () => {
    const result = run("--root");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("--root needs a value");
  });
});
