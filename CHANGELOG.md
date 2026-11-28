# Changelog

## [Unreleased]

## [0.1.2] - 2026-11-28

### Fixed

- Make the release workflow safe to re-run, and wait for the MCP Registry to see the npm version before it publishes. The 0.1.1 run published npm, the bundle and the image, then the registry answered 404 for a version npm had just listed.

### Changed

- Rewrite the install section as a table of who does what, add the Cursor and VS Code file locations, and explain that `codex exec` needs the server installed globally.

---
**Full Changelog**: https://github.com/angelscript-tools/angelscript-mcp/compare/v0.1.1...v0.1.2

## [0.1.1] - 2026-11-28

### Fixed

- Keep module and diagnostic paths relative when the workspace root is given with Windows short names (`RUNNER~1`) or through a symlink or junction. The root is now resolved to the path the language server uses.
- Build the container image on Debian 13. The `angel_lsp` Linux build needs glibc 2.38 and did not start on the Debian 12 image.

---
**Full Changelog**: https://github.com/angelscript-tools/angelscript-mcp/compare/v0.1.0...v0.1.1

## [0.1.0] - 2026-11-28

### Added

- Add the MCP server with eight tools: `angelscript_project_info`, `angelscript_check`, `angelscript_host_api`, `angelscript_find_symbol`, `angelscript_find_references`, `angelscript_file_outline`, `angelscript_describe_symbol` and `angelscript_rename_symbol`.
- Add compact Markdown output with an optional `json` format, paging with `limit` and `offset`, a 20 000 character cap, and errors that suggest the closest symbol.
- Add `readOnlyHint` annotations so agents such as Codex can call the read tools without approval.
- Read the host stub, modules and search directories from `.vscode/settings.json`.
- Find `angel_lsp` from `--lsp-path`, `ANGELSCRIPT_LSP_PATH`, `PATH`, or a checksummed download of the pinned release.
- Add the npm package, the `.mcpb` bundle for Claude Desktop, the container image and the MCP Registry manifest.

---
**Full Changelog**: https://github.com/angelscript-tools/angelscript-mcp/commits/v0.1.0
