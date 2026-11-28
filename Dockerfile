# syntax=docker/dockerfile:1
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci
COPY src ./src
RUN npm run build && npm prune --omit=dev

# The angel_lsp Linux build needs glibc 2.38 or newer, which Debian 12 images lack.
FROM node:22-trixie-slim
ARG LSP_VERSION
ARG LSP_BASE_URL=https://github.com/angelscript-tools/angelscript-lsp/releases/download
LABEL io.modelcontextprotocol.server.name="io.github.angelscript-tools/angelscript-mcp"
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*
RUN set -eu; \
    base="${LSP_BASE_URL}/v${LSP_VERSION}"; \
    asset="angel_lsp-${LSP_VERSION}-linux-x64.tar.gz"; \
    curl -fsSL "$base/$asset" -o "/tmp/$asset"; \
    curl -fsSL "$base/SHA256SUMS" -o /tmp/SHA256SUMS; \
    (cd /tmp && grep -E "[ *]${asset}\$" SHA256SUMS | sha256sum -c -); \
    mkdir -p /opt/angel_lsp && tar -xzf "/tmp/$asset" -C /opt/angel_lsp && rm -f "/tmp/$asset" /tmp/SHA256SUMS; \
    chmod +x /opt/angel_lsp/angel_lsp
ENV ANGELSCRIPT_LSP_PATH=/opt/angel_lsp/angel_lsp
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
COPY package.json ./
WORKDIR /workspace
ENTRYPOINT ["node", "/app/dist/index.js", "--root", "/workspace"]
