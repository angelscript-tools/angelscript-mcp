# Contributing

**[English](CONTRIBUTING.md)** | **[Español](docs/CONTRIBUTING.es.md)**

## Set up

You need Node.js 20 or newer and an `angel_lsp` executable ([releases](https://github.com/angelscript-tools/angelscript-lsp/releases)).

~~~sh
npm ci
npm run build
ANGELSCRIPT_LSP_PATH=/path/to/angel_lsp npm test
~~~

Without `ANGELSCRIPT_LSP_PATH` the unit tests run and the integration tests are skipped.

## Rules for tools

- Name tools `angelscript_<verb>_<noun>` in snake_case.
- Take a symbol name (`Namespace::Class::member`) before a position. Positions in input and output are 1-based.
- Return compact Markdown by default and JSON on request. Cap the size and say how to narrow the query.
- Write errors the agent can act on: say what was wrong, suggest the closest name, and show a valid call.
- Mark every tool with annotations. Only a tool that writes files is not `readOnlyHint`.
- Read files from disk on every call. Never keep text the agent did not save.
- Write logs to stderr only. Stdout belongs to the MCP protocol.

## Tests

Add a test in `test/tools.test.ts` for every tool change. The fixture generates random identifiers, so a test cannot pass by matching a fixed name. Check that a new test fails when the behaviour it covers is broken.

## Commits

Use `<type>(<scope>): <short imperative description>` with the types `feat`, `fix`, `test`, `perf`, `refactor`, `docs`, `chore`. Update `CHANGELOG.md` for any change a user can see.
