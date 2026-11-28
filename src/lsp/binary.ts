import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const EXE = process.platform === "win32" ? "angel_lsp.exe" : "angel_lsp";
const DEFAULT_RELEASES = "https://github.com/angelscript-tools/angelscript-lsp/releases/download";

/** Release platform name for this machine, or undefined when no build exists. */
export function releasePlatform(platform = process.platform, arch = process.arch): string | undefined {
  const os_ = platform === "win32" ? "windows" : platform === "darwin" ? "macos" : platform === "linux" ? "linux" : undefined;
  const cpu = arch === "x64" ? "x64" : arch === "ia32" ? "x86" : arch === "arm64" && os_ === "macos" ? "arm64" : undefined;
  return os_ && cpu ? `${os_}-${cpu}` : undefined;
}

function cacheRoot(): string {
  if (process.env.XDG_CACHE_HOME) return path.join(process.env.XDG_CACHE_HOME, "angelscript-mcp");
  if (process.platform === "win32" && process.env.LOCALAPPDATA) return path.join(process.env.LOCALAPPDATA, "angelscript-mcp");
  return path.join(os.homedir(), ".cache", "angelscript-mcp");
}

function findOnPath(): string | undefined {
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    const candidate = path.join(dir, EXE);
    if (dir && existsSync(candidate)) return candidate;
  }
  return undefined;
}

/** Finds the SHA-256 of `asset` in sha256sum output, in text or binary (`*name`) form. */
export function checksumFor(sums: string, asset: string): string | undefined {
  for (const line of sums.split(/\r?\n/)) {
    const match = /^([0-9a-fA-F]{64}) [ *](.+)$/.exec(line.trim());
    if (match && match[2] === asset) return match[1].toLowerCase();
  }
  return undefined;
}

/**
 * The tar that can extract zip archives. On Windows a GNU tar earlier on PATH,
 * such as the one shipped with Git, cannot, so use the system bsdtar.
 */
export function tarExecutable(): string {
  if (process.platform !== "win32") return "tar";
  const system = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
  return existsSync(system) ? system : "tar";
}

async function download(url: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`download failed (${response.status}) for ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

async function fetchRelease(version: string, platform: string, target: string): Promise<void> {
  const ext = platform.startsWith("windows") ? "zip" : "tar.gz";
  const asset = `angel_lsp-${version}-${platform}.${ext}`;
  const base = `${process.env.ANGELSCRIPT_MCP_RELEASES_URL ?? DEFAULT_RELEASES}/v${version}`;
  const sums = (await download(`${base}/SHA256SUMS`)).toString("utf8");
  const expected = checksumFor(sums, asset);
  if (!expected) throw new Error(`SHA256SUMS of v${version} does not list ${asset}`);
  const archive = await download(`${base}/${asset}`);
  const actual = createHash("sha256").update(archive).digest("hex");
  if (actual !== expected) throw new Error(`checksum mismatch for ${asset}: expected ${expected}, got ${actual}`);
  await mkdir(target, { recursive: true });
  const file = path.join(target, asset);
  await writeFile(file, archive);
  try {
    await run(tarExecutable(), ["-xf", file, "-C", target]);
  } finally {
    await rm(file, { force: true });
  }
}

export interface BinaryOptions {
  /** Value of --lsp-path, if any. */
  explicit?: string;
  /** angel_lsp release to download when nothing else is found. */
  version: string;
  log: (message: string) => void;
}

/**
 * Finds angel_lsp: --lsp-path, then ANGELSCRIPT_LSP_PATH, then PATH,
 * then a checksummed download of the pinned release into the user cache.
 */
export async function resolveBinary(options: BinaryOptions): Promise<string> {
  for (const candidate of [options.explicit, process.env.ANGELSCRIPT_LSP_PATH]) {
    if (candidate) {
      if (!existsSync(candidate)) throw new Error(`angel_lsp not found at '${candidate}'`);
      return path.resolve(candidate);
    }
  }
  const onPath = findOnPath();
  if (onPath) return onPath;

  const platform = releasePlatform();
  if (!platform) {
    throw new Error(`no angel_lsp build exists for ${process.platform}-${process.arch}. Build it from source and set ANGELSCRIPT_LSP_PATH.`);
  }
  const target = path.join(cacheRoot(), `angel_lsp-${options.version}-${platform}`);
  const cached = path.join(target, EXE);
  if (existsSync(cached)) return cached;
  options.log(`downloading angel_lsp ${options.version} for ${platform}`);
  try {
    await fetchRelease(options.version, platform, target);
  } catch (error) {
    throw new Error(
      `cannot download angel_lsp ${options.version}: ${(error as Error).message}. Install angel_lsp from https://github.com/angelscript-tools/angelscript-lsp/releases and set ANGELSCRIPT_LSP_PATH.`,
    );
  }
  if (!existsSync(cached)) throw new Error(`the archive did not contain ${EXE}`);
  return cached;
}

/** Reads the pinned angel_lsp version from this package's manifest. */
export async function pinnedVersion(packageJson: URL): Promise<string> {
  return (JSON.parse(await readFile(packageJson, "utf8")) as { angelLspVersion: string }).angelLspVersion;
}
