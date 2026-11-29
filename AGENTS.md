# angelscript-mcp

MCP server (TypeScript, Node 20+) that wraps the `angel_lsp` language server for AngelScript. Read `CONTRIBUTING.md` for the rules every tool follows.

- `src/lsp/client.ts` runs `angel_lsp` as a child process over stdio, with `--enable-pull-diagnostics`. It sends `workspace/didChangeConfiguration` with the `angelscript.*` keys of `.vscode/settings.json`.
- `src/symbols/resolve.ts` turns `Ns::Class::member` or `path:line` into declarations and suggests names for typos.
- `src/tools/<tool>.ts` registers one tool each. `src/server.ts` lists them.
- `test/` runs the built server through the MCP SDK client against a generated workspace. Build before testing: `npm run build`, then `ANGELSCRIPT_LSP_PATH=<angel_lsp> npm test`.

In server mode, never write to stdout except through the MCP transport (`--help` and `--version` print to stdout). Keep `server.json`, `manifest.json` and `package.json` on the same version; CI checks it.

## Layout

- `src/`: TypeScript sources (`index.ts`, `server.ts`, `context.ts`, `config/`, `format/`, `lsp/`, `symbols/`, `tools/`).
- `test/`: Vitest suite (`unit.test.ts`, `tools.test.ts`, `binary.test.ts`, `cli.test.ts`, `fixture.ts`, `harness.ts`).
- `scripts/extract-release-notes.py`: extracts a version section from `CHANGELOG.md`.
- `evals/`, `docs/`, `.github/workflows/`: eval fixtures, Spanish docs (`docs/*.es.md`), CI and release workflows.
- `package.json`, `server.json`, `manifest.json`, `Dockerfile`, `tsconfig.json`.

## Build and test

```sh
npm ci
npm run typecheck
npm run build
npm test
ANGELSCRIPT_LSP_PATH=/path/to/angel_lsp npm test
```

## Rules

- Follow `.editorconfig` and `tsconfig.json` (`strict: true`).
- Never commit personal paths, emails, or usernames; keep `docs/*.es.md` in sync with English docs.
- Only the user commits, pushes, or tags.

## Skills

- [build-and-test](.agents/skills/build-and-test/SKILL.md): typecheck, build, test, and dry-run package checks.
- [release](.agents/skills/release/SKILL.md): tag and publish npm, `.mcpb`, GHCR Docker image, GitHub Release, and MCP Registry.
