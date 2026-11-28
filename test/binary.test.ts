import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { releasePlatform, resolveBinary, tarExecutable } from "../src/lsp/binary.js";

const platform = releasePlatform();
const exe = process.platform === "win32" ? "angel_lsp.exe" : "angel_lsp";

describe.skipIf(!platform)("resolveBinary download", () => {
  const version = "9.9.9";
  let http: Server;
  let base: string;
  let work: string;
  let sums: string;
  let hits: string[];
  const saved = { ...process.env };

  beforeAll(async () => {
    work = await mkdtemp(path.join(os.tmpdir(), "asmcp-rel-"));
    const stage = path.join(work, "stage");
    await mkdir(stage);
    await writeFile(path.join(stage, exe), "fake");
    const ext = platform!.startsWith("windows") ? "zip" : "tar.gz";
    const asset = `angel_lsp-${version}-${platform}.${ext}`;
    const archive = path.join(work, asset);
    const tar = spawnSync(tarExecutable(), ext === "zip" ? ["-a", "-cf", archive, "-C", stage, "."] : ["-czf", archive, "-C", stage, "."]);
    expect(tar.status).toBe(0);
    const digest = createHash("sha256").update(await readFile(archive)).digest("hex");
    sums = `${digest}  ${asset}\n`;
    hits = [];
    http = createServer(async (request, response) => {
      hits.push(request.url!);
      if (request.url === `/v${version}/SHA256SUMS`) return void response.end(sums);
      if (request.url === `/v${version}/${asset}`) return void response.end(await readFile(archive));
      response.statusCode = 404;
      response.end();
    });
    await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>((resolve) => http.close(() => resolve())));

  afterEach(() => {
    process.env = { ...saved };
  });

  async function isolate(): Promise<string> {
    const cache = await mkdtemp(path.join(os.tmpdir(), "asmcp-cache-"));
    delete process.env.ANGELSCRIPT_LSP_PATH;
    // Keep tar reachable, but drop any directory that holds an angel_lsp.
    process.env.PATH = (saved.PATH ?? "")
      .split(path.delimiter)
      .filter((dir) => dir && !existsSync(path.join(dir, exe)))
      .join(path.delimiter);
    process.env.XDG_CACHE_HOME = cache;
    process.env.ANGELSCRIPT_MCP_RELEASES_URL = base;
    return cache;
  }

  it("downloads, verifies and caches the pinned release", async () => {
    await isolate();
    hits.length = 0;
    const logs: string[] = [];
    const first = await resolveBinary({ version, log: (m) => logs.push(m) });
    expect(path.basename(first)).toBe(exe);
    expect(await readFile(first, "utf8")).toBe("fake");
    expect(logs.join()).toContain("downloading angel_lsp 9.9.9");
    const downloads = hits.length;
    const second = await resolveBinary({ version, log: () => undefined });
    expect(second).toBe(first);
    expect(hits.length).toBe(downloads);
  });

  it("refuses an archive whose checksum does not match", async () => {
    await isolate();
    const good = sums;
    sums = `${"0".repeat(64)}  ${sums.split(/\s+/)[1]}\n`;
    try {
      await expect(resolveBinary({ version, log: () => undefined })).rejects.toThrow(/checksum mismatch/);
    } finally {
      sums = good;
    }
  });

  it("explains a release that does not exist", async () => {
    await isolate();
    await expect(resolveBinary({ version: "0.0.1", log: () => undefined })).rejects.toThrow(/cannot download angel_lsp 0\.0\.1.*ANGELSCRIPT_LSP_PATH/s);
  });

  it("prefers an explicit path over any download", async () => {
    await isolate();
    const file = path.join(work, "stage", exe);
    expect(await resolveBinary({ explicit: file, version, log: () => undefined })).toBe(path.resolve(file));
  });
});
