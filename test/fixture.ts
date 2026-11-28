import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export interface Fixture {
  root: string;
  hostClass: string;
  hostNamespace: string;
  hostSpawn: string;
  hostLog: string;
  hostDamage: string;
  scriptClass: string;
  scriptMethod: string;
  /** The spawn call as written in main.as, one letter short so it fails to compile. */
  misspelledSpawn: string;
}

function ident(prefix: string): string {
  const letters = Array.from(randomBytes(6), (byte) => String.fromCharCode(97 + (byte % 26))).join("");
  return prefix + letters[0].toUpperCase() + letters.slice(1);
}

/**
 * Creates a throwaway workspace with random identifiers: a host stub, a util
 * script and a main script with three injected errors. Randomness keeps the
 * tests honest about not depending on fixed names.
 */
export async function createFixture(): Promise<Fixture> {
  const root = await mkdtemp(path.join(os.tmpdir(), "asmcp-"));
  const fixture: Fixture = {
    root,
    hostClass: ident("Ent"),
    hostNamespace: ident("Host"),
    hostSpawn: ident("Spawn"),
    hostLog: ident("Log"),
    hostDamage: ident("Hurt"),
    scriptClass: ident("Actor"),
    scriptMethod: ident("Tick"),
    misspelledSpawn: "",
  };
  fixture.misspelledSpawn = fixture.hostSpawn.slice(0, -1);
  for (const dir of [".vscode", "api", "scripts"]) await mkdir(path.join(root, dir), { recursive: true });

  await writeFile(
    path.join(root, ".vscode", "settings.json"),
    JSON.stringify({
      "angelscript.include.implicitExtension": true,
      "angelscript.searchDirectories": ["${workspaceFolder}/scripts"],
      "angelscript.modules": [{ name: "Game", entry: "${workspaceFolder}/scripts/main.as" }],
      "angelscript.predefined.active": "${workspaceFolder}/api/game.as.predefined",
    }),
  );
  await writeFile(
    path.join(root, "api", "game.as.predefined"),
    `
class ${fixture.hostClass} {
    // Current health points.
    int Health() const;
    // Removes health points from the entity.
    void ${fixture.hostDamage}(int amount);
}

namespace ${fixture.hostNamespace} {
    // Writes a line to the host console.
    void ${fixture.hostLog}(const string &in message);
    // Creates an entity by name, or null when the name is unknown.
    ${fixture.hostClass}@ ${fixture.hostSpawn}(const string &in name);
}
`,
  );
  await writeFile(path.join(root, "scripts", "util.as"), `int Twice(int value)\n{\n    return value * 2;\n}\n`);
  await writeFile(path.join(root, "scripts", "main.as"), mainScript(fixture, true));
  return fixture;
}

/** Text of main.as. With `broken` it holds three compile errors. */
export function mainScript(fixture: Fixture, broken: boolean): string {
  const spawn = broken ? fixture.misspelledSpawn : fixture.hostSpawn;
  const message = broken ? "missingText" : '"ready"';
  const result = broken ? "string result = Twice(4);" : "int result = Twice(4);";
  return `#include "util"

class ${fixture.scriptClass}
{
    int hits = 0;

    void ${fixture.scriptMethod}(${fixture.hostClass}@ target)
    {
        target.${fixture.hostDamage}(Twice(3));
        hits++;
    }
}

void main()
{
    ${fixture.hostClass}@ e = ${fixture.hostNamespace}::${spawn}("rat");
    ${fixture.hostNamespace}::${fixture.hostLog}(${message});
    ${result}
    ${fixture.scriptClass} actor;
    actor.${fixture.scriptMethod}(e);
    hits_unused(result);
}

void hits_unused(int value) {}
`;
}
