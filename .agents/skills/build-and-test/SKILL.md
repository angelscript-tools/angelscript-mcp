---
name: build-and-test
description: Use when building, typechecking, running tests, or validating npm and MCPB packages in angelscript-mcp.
---

# Build and Test

## Steps

1. Install dependencies:
   ```sh
   npm ci
   ```
2. Typecheck without emitting files:
   ```sh
   npm run typecheck
   ```
3. Compile TypeScript to `dist/`:
   ```sh
   npm run build
   ```
4. Run unit tests. The integration suite skips when `ANGELSCRIPT_LSP_PATH` is unset or names a file that does not exist, and a mistyped path skips it silently; `npm test` also runs the CLI and binary-download tests, which need no LSP:
   ```sh
   npm test
   ```
5. Run the full suite including MCP integration tests against `angel_lsp`, and check in the vitest summary that the integration files ran instead of being skipped:
   ```sh
   ANGELSCRIPT_LSP_PATH=/path/to/angel_lsp npm test
   ```
6. Run package dry-run and manifest checks from `.github/workflows/ci.yml`:
   ```sh
   npm pack --dry-run
   npx --yes @anthropic-ai/mcpb validate manifest.json
   ```
7. Check that the manifests agree, as CI does (`.github/workflows/ci.yml`, step "Check manifests agree"): the versions in `server.json` (`version`, `packages[0].version`) and `manifest.json` equal the one in `package.json`, and `server.json` `name` equals `package.json` `mcpName`. Schema validation alone does not compare them.

## Expected result

- `typecheck` and `build` exit 0 with no TypeScript errors.
- `vitest run` passes all unit tests (and integration tests when `ANGELSCRIPT_LSP_PATH` points to `angel_lsp`).
- `manifest.json` validates, and `package.json` (`version`, `mcpName`), `server.json` (`version`, `packages[0].version`, `name`), and `manifest.json` (`version`) agree.

## Rules

- In server mode, never write to stdout except through the MCP stdio transport; log to stderr only. The CLI flags `--help` and `--version` print to stdout by design.
- Read scripts from disk on every tool call; never cache unsaved agent edits.
- Keep all tracked files free of personal paths, emails, or usernames.
- Only the user commits, pushes, or tags.
