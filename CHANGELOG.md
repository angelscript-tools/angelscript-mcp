# Changelog

## [Unreleased]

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
