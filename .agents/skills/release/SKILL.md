---
name: release
description: Use when preparing or troubleshooting a tagged release of angelscript-mcp across npm, MCPB, GHCR, GitHub Releases, and the MCP Registry.
---

# Release

## Prerequisites

- `package.json`, `server.json` (`version` and `packages[0].version`), and `manifest.json` (`version`) must all declare the same `X.Y.Z` version.
- `package.json` `angelLspVersion` must name the `angel_lsp` release used by `Dockerfile` (`LSP_VERSION`) and CI.
- `CHANGELOG.md` must contain a `## [X.Y.Z]` section (verified with `python -I scripts/extract-release-notes.py --tag vX.Y.Z`).
- **GHCR package visibility**: `ghcr.io/angelscript-tools/angelscript-mcp` must be set to **public** on GitHub Packages before the release job can pass and downstream pulls succeed.

## Workflow (`.github/workflows/release.yml`)

Triggered when the user pushes tag `vX.Y.Z`:

1. Verifies `v${version}` matches `package.json`, exports `VERSION` and `LSP_VERSION`, runs `npm ci`, `npm run typecheck`, and `npm run build`.
2. Publishes `@angelscript-tools/mcp` to npm (`npm publish --provenance --access public`; skips if already listed).
3. Builds `angelscript-mcp-${VERSION}.mcpb` via `npx --yes @anthropic-ai/mcpb pack . "angelscript-mcp-${VERSION}.mcpb"` after `npm ci --omit=dev` (or downloads existing asset on re-run) and updates `server.json` `fileSha256`, download URL, and OCI identifier.
4. Logs in to `ghcr.io` and builds/pushes `Dockerfile` (`--build-arg LSP_VERSION=...`) as `:X.Y.Z` and `:latest`.
5. Creates the GitHub Release with `python -I scripts/extract-release-notes.py --tag "$GITHUB_REF_NAME" --output notes.md` and `gh release create "$GITHUB_REF_NAME" "angelscript-mcp-${VERSION}.mcpb" --title "$GITHUB_REF_NAME" --notes-file notes.md --verify-tag`; skips if the release already exists.
6. Downloads and cosign-verifies `mcp-publisher`, waits for npm visibility, and runs `./mcp-publisher login github-oidc` and `./mcp-publisher publish`.

## Rules

- Only the user creates or pushes git tags.
- Most steps skip work that is already done, so a late failure (such as MCP Registry propagation) can be re-run from GitHub Actions. The Docker step is not idempotent: it pushes `:X.Y.Z` and `:latest` every time, so re-running an older tag after a newer release moves `:latest` back. Re-run only the latest tag, or re-push `:latest` by hand afterwards.
