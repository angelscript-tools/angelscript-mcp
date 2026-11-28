import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFixture, mainScript, type Fixture } from "./fixture.js";
import { LSP_PATH, startServer } from "./harness.js";

describe.skipIf(!LSP_PATH)("tools against a real angel_lsp", () => {
  let fixture: Fixture;
  let server: Awaited<ReturnType<typeof startServer>>;

  beforeAll(async () => {
    fixture = await createFixture();
    server = await startServer(fixture.root);
  }, 60_000);

  afterAll(async () => {
    await server?.close();
  });

  it("lists eight prefixed tools, all annotated", async () => {
    const { tools } = await server.client.listTools();
    expect(tools).toHaveLength(8);
    for (const tool of tools) {
      expect(tool.name).toMatch(/^angelscript_[a-z_]+$/);
      expect(tool.annotations?.readOnlyHint).toBeDefined();
      expect(tool.description!.length).toBeGreaterThan(60);
    }
    expect(tools.filter((tool) => tool.annotations?.readOnlyHint === false).map((tool) => tool.name)).toEqual(["angelscript_rename_symbol"]);
  });

  it("project_info reports modules and host stubs read from settings.json", async () => {
    const result = await server.call("angelscript_project_info");
    expect(result.isError).toBe(false);
    expect(result.text).toContain("Host API stubs: api/game.as.predefined");
    expect(result.text).toContain("Game (scripts/main.as)");
    expect(result.text).toContain("Scripts: 2 .as files");
    expect(result.text).toContain("no-rules-file");
  });

  it("project_info lists the host stub on the first call of a minimal project", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "asmcp-min-"));
    await mkdir(path.join(root, ".vscode"));
    await mkdir(path.join(root, "api"));
    await mkdir(path.join(root, "scripts"));
    await writeFile(path.join(root, "api", "game.as.predefined"), ["namespace Game { void Spawn(); }", ""].join("\n"));
    await writeFile(path.join(root, "scripts", "main.as"), ["void main()", "{", "    Game::Spawn();", "}", ""].join("\n"));
    await writeFile(
      path.join(root, ".vscode", "settings.json"),
      JSON.stringify({ "angelscript.predefined.active": "${workspaceFolder}/api/game.as.predefined" }),
    );
    const minimal = await startServer(root);
    try {
      const info = await minimal.call("angelscript_project_info");
      expect(info.text).toContain("Host API stubs: api/game.as.predefined");
      expect(info.text).not.toContain("no-predefined");
    } finally {
      await minimal.close();
      await rm(root, { recursive: true, force: true });
    }
  }, 60_000);

  it("keeps paths relative when the root is given through a link", async () => {
    const link = `${fixture.root}-link`;
    await symlink(fixture.root, link, process.platform === "win32" ? "junction" : "dir");
    const linked = await startServer(link);
    try {
      const info = await linked.call("angelscript_project_info");
      expect(info.text).toContain("Game (scripts/main.as)");
      const check = await linked.call("angelscript_check", { min_severity: "error" });
      expect(check.text).toContain("scripts/main.as:17:");
    } finally {
      await linked.close();
      await rm(link, { force: true });
    }
  }, 60_000);

  it("check reports the injected errors with relative 1-based positions", async () => {
    const result = await server.call("angelscript_check", { min_severity: "error" });
    expect(result.text).toMatch(/^3 errors|^[3-9] errors/);
    expect(result.text).toContain("scripts/main.as:17:");
    expect(result.text).toContain("missingText");
    expect(result.text).not.toContain(fixture.root);
  });

  it("check supports json, paging and path filters", async () => {
    const result = await server.call("angelscript_check", {
      paths: ["scripts"],
      min_severity: "error",
      limit: 1,
      response_format: "json",
    });
    expect(result.structured).toBeDefined();
    const data = result.structured as { problems: unknown[]; has_more: boolean; next_offset: number; files: number };
    expect(data.problems).toHaveLength(1);
    expect(data.has_more).toBe(true);
    expect(data.next_offset).toBe(1);
    expect(data.files).toBe(2);
  });

  it("check rejects paths outside the workspace root with advice", async () => {
    const result = await server.call("angelscript_check", { paths: ["../outside.as"] });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("outside the workspace root");
  });

  it("host_api finds a function by part of its name, with its documentation", async () => {
    const result = await server.call("angelscript_host_api", { query: fixture.hostSpawn.slice(0, 7) });
    expect(result.isError).toBe(false);
    expect(result.text).toContain(`${fixture.hostNamespace}::${fixture.hostSpawn}(const string &in name)`);
    expect(result.text).toContain("Creates an entity by name");
  });

  it("host_api lists the members of a host type", async () => {
    const result = await server.call("angelscript_host_api", { query: fixture.hostClass, kind: "type" });
    expect(result.text).toContain("members:");
    expect(result.text).toContain(fixture.hostDamage);
  });

  it("host_api suggests the closest name instead of inventing one", async () => {
    const wrong = fixture.hostSpawn.replace(/.$/, "") + "zz";
    const result = await server.call("angelscript_host_api", { query: wrong });
    expect(result.isError).toBe(true);
    expect(result.text).toContain(fixture.hostSpawn);
    expect(result.text).toContain("Do not invent");
  });

  it("host_api tolerates omitted letters and only suggests host names", async () => {
    const result = await server.call("angelscript_host_api", { query: "Spwn" });
    expect(result.isError).toBe(true);
    expect(result.text).toContain(fixture.hostSpawn);
    expect(result.text).not.toContain("`main`");
  });

  it("host_api prints a type once, not as 'class  class'", async () => {
    const result = await server.call("angelscript_host_api", { query: fixture.hostClass, kind: "type" });
    expect(result.text).not.toContain("class  class");
    expect(result.text).toContain(`int Health() const`);
  });

  it("find_symbol finds script declarations and can return the body", async () => {
    const result = await server.call("angelscript_find_symbol", { name_path: fixture.scriptClass, include_body: true });
    expect(result.text).toContain(`scripts/main.as:3  class  ${fixture.scriptClass}`);
    expect(result.text).toContain("int hits = 0;");
  });

  it("find_symbol filters by kind and by qualifier", async () => {
    const result = await server.call("angelscript_find_symbol", {
      name_path: `${fixture.scriptClass}::${fixture.scriptMethod}`,
      kinds: ["method"],
      scope: "scripts",
    });
    expect(result.text).toContain(`${fixture.scriptClass}::${fixture.scriptMethod}`);
    expect(result.text.split("\n")).toHaveLength(1);
  });

  it("find_symbol answers a misspelled name with suggestions", async () => {
    const result = await server.call("angelscript_find_symbol", { name_path: "Acter" + fixture.scriptClass.slice(5) });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Did you mean");
  });

  it("file_outline shows classes with nested members and signatures", async () => {
    const result = await server.call("angelscript_file_outline", { path: "scripts/main.as" });
    expect(result.text).toContain(`class ${fixture.scriptClass}`);
    expect(result.text).toContain(`  method void ${fixture.scriptMethod}(${fixture.hostClass}@ target)`);
    expect(result.text).toContain("function void main()");
  });

  it("describe_symbol gives the signature of a script function", async () => {
    const result = await server.call("angelscript_describe_symbol", { symbol: "Twice" });
    expect(result.text).toContain("int Twice(int value)");
    expect(result.text).toContain("scripts/util.as:1");
  });

  it("describe_symbol accepts path:line", async () => {
    const result = await server.call("angelscript_describe_symbol", { symbol: "scripts/util.as:3" });
    expect(result.text).toContain("Twice");
  });

  it("find_references groups uses by file with source lines", async () => {
    const result = await server.call("angelscript_find_references", { symbol: "Twice" });
    expect(result.isError).toBe(false);
    expect(result.text).toMatch(/\d+ references? to Twice in \d+ files?/);
    expect(result.text).toContain("scripts/main.as");
    expect(result.text).toContain("Twice(3)");
  });

  it("disk edits are picked up by the next check", async () => {
    await writeFile(path.join(fixture.root, "scripts", "main.as"), mainScript(fixture, false));
    const result = await server.call("angelscript_check", { min_severity: "error" });
    expect(result.text).toContain("0 errors");
  });

  it("rename previews without writing, then applies when asked", async () => {
    const file = path.join(fixture.root, "scripts", "main.as");
    const before = await readFile(file, "utf8");
    const preview = await server.call("angelscript_rename_symbol", {
      symbol: `${fixture.scriptClass}::${fixture.scriptMethod}`,
      new_name: "Advance",
    });
    expect(preview.text).toContain("Preview only");
    expect(await readFile(file, "utf8")).toBe(before);

    const applied = await server.call("angelscript_rename_symbol", {
      symbol: `${fixture.scriptClass}::${fixture.scriptMethod}`,
      new_name: "Advance",
      apply: true,
    });
    expect(applied.isError).toBe(false);
    const after = await readFile(file, "utf8");
    expect(after).toContain(`void Advance(`);
    expect(after).toContain("actor.Advance(e)");
    expect(after).not.toContain(fixture.scriptMethod);
    const check = await server.call("angelscript_check", { min_severity: "error" });
    expect(check.text).toContain("0 errors");
  });

  it("rename refuses host API names and invalid identifiers", async () => {
    const host = await server.call("angelscript_rename_symbol", { symbol: `${fixture.hostNamespace}::${fixture.hostSpawn}`, new_name: "Other" });
    expect(host.isError).toBe(true);
    expect(host.text).toContain("host API");
    const result = await server.client.callTool({ name: "angelscript_rename_symbol", arguments: { symbol: "Twice", new_name: "1bad" } });
    expect(result.isError).toBe(true);
  });
});
