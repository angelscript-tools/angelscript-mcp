# angelscript-mcp

MCP server (TypeScript, Node 20+) that wraps the `angel_lsp` language server for AngelScript. Read `CONTRIBUTING.md` for the rules every tool follows.

- `src/lsp/client.ts` runs `angel_lsp` as a child process over stdio, with `--enable-pull-diagnostics`. It sends `workspace/didChangeConfiguration` with the `angelscript.*` keys of `.vscode/settings.json`.
- `src/symbols/resolve.ts` turns `Ns::Class::member` or `path:line` into declarations and suggests names for typos.
- `src/tools/<tool>.ts` registers one tool each. `src/server.ts` lists them.
- `test/` runs the built server through the MCP SDK client against a generated workspace. Build before testing: `npm run build`, then `ANGELSCRIPT_LSP_PATH=<angel_lsp> npm test`.

Never write to stdout except through the MCP transport. Keep `server.json`, `manifest.json` and `package.json` on the same version; CI checks it.
