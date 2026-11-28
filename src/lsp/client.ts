import { spawn, type ChildProcess } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  createMessageConnection,
  StreamMessageReader,
  StreamMessageWriter,
  type MessageConnection,
} from "vscode-jsonrpc/node";

export interface LspClientOptions {
  /** Absolute path of the angel_lsp executable. */
  command: string;
  /** Absolute workspace root. */
  root: string;
  /** Nested `angelscript` settings sent with workspace/didChangeConfiguration. */
  settings: Record<string, unknown>;
  log: (message: string) => void;
}

export interface Position {
  line: number;
  character: number;
}

export interface Range {
  start: Position;
  end: Position;
}

export interface Location {
  uri: string;
  range: Range;
}

export interface Diagnostic {
  range: Range;
  severity?: number;
  code?: string | number;
  message: string;
  source?: string;
}

const REQUEST_TIMEOUT_MS = 120_000;

/** Converts a file path to the URI form the language server expects. */
export function toUri(absPath: string): string {
  return pathToFileURL(absPath).toString();
}

/** Converts a language server URI back to a normalized absolute path. */
export function fromUri(uri: string): string {
  return path.normalize(fileURLToPath(uri));
}

/**
 * Thin JSON-RPC client over the stdio of one angel_lsp child process.
 * Documents are synchronized from disk on every use, so the server always
 * analyzes what the agent last wrote.
 */
export class LspClient {
  private child?: ChildProcess;
  private connection?: MessageConnection;
  private readonly versions = new Map<string, number>();
  private readonly texts = new Map<string, string>();

  constructor(private readonly options: LspClientOptions) {}

  async start(): Promise<void> {
    const child = spawn(this.options.command, ["--enable-pull-diagnostics"], { stdio: ["pipe", "pipe", "pipe"] });
    this.child = child;
    child.stderr.on("data", (chunk: Buffer) => this.options.log(`angel_lsp: ${chunk.toString().trimEnd()}`));
    const exited = new Promise<never>((_, reject) => {
      child.once("error", (error) => reject(new Error(`cannot start angel_lsp: ${error.message}`)));
      child.once("exit", (code) => reject(new Error(`angel_lsp exited with code ${code}`)));
    });
    exited.catch(() => undefined);

    const connection = createMessageConnection(
      new StreamMessageReader(child.stdout!),
      new StreamMessageWriter(child.stdin!),
    );
    this.connection = connection;
    connection.onRequest("workspace/configuration", () => []);
    connection.onRequest("client/registerCapability", () => null);
    connection.onRequest("client/unregisterCapability", () => null);
    connection.onRequest("window/workDoneProgress/create", () => null);
    connection.onNotification(() => undefined);
    connection.listen();

    const rootUri = toUri(this.options.root);
    await Promise.race([
      connection.sendRequest("initialize", {
        processId: process.pid,
        clientInfo: { name: "angelscript-mcp" },
        rootUri,
        workspaceFolders: [{ uri: rootUri, name: path.basename(this.options.root) }],
        capabilities: {
          textDocument: { diagnostic: {}, hover: { contentFormat: ["markdown", "plaintext"] } },
          workspace: { configuration: true, workspaceFolders: true },
        },
      }),
      exited,
    ]);
    await connection.sendNotification("initialized", {});
    await connection.sendNotification("workspace/didChangeConfiguration", {
      settings: { angelscript: this.options.settings },
    });
  }

  async request<T>(method: string, params: unknown): Promise<T> {
    if (!this.connection) throw new Error("language server is not running");
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${method} timed out`)), REQUEST_TIMEOUT_MS);
    });
    try {
      return await Promise.race([this.connection.sendRequest<T>(method, params), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Opens the file or sends its new content, then returns its URI. */
  async sync(absPath: string): Promise<string> {
    if (!this.connection) throw new Error("language server is not running");
    const uri = toUri(absPath);
    const text = await readFile(absPath, "utf8");
    const version = this.versions.get(uri);
    if (version === undefined) {
      this.versions.set(uri, 1);
      this.texts.set(uri, text);
      await this.connection.sendNotification("textDocument/didOpen", {
        textDocument: { uri, languageId: "angelscript", version: 1, text },
      });
    } else if (this.texts.get(uri) !== text) {
      this.versions.set(uri, version + 1);
      this.texts.set(uri, text);
      await this.connection.sendNotification("textDocument/didChange", {
        textDocument: { uri, version: version + 1 },
        contentChanges: [{ text }],
      });
    }
    return uri;
  }

  async diagnostics(uri: string): Promise<Diagnostic[]> {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const report = await this.request<{ items?: Diagnostic[] }>("textDocument/diagnostic", {
          textDocument: { uri },
        });
        return report.items ?? [];
      } catch (error) {
        if (attempt === 3) throw error;
        await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
      }
    }
    return [];
  }

  async dispose(): Promise<void> {
    try {
      await this.connection?.sendRequest("shutdown");
      await this.connection?.sendNotification("exit");
    } catch {
      // The process may already be gone.
    }
    this.connection?.dispose();
    this.child?.kill();
  }
}
