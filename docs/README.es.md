# angelscript-mcp

**[English](../README.md)** | **[Español](README.es.md)**

[![npm](https://img.shields.io/npm/v/@angelscript-tools/mcp)](https://www.npmjs.com/package/@angelscript-tools/mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](../LICENSE)

Un servidor [MCP](https://modelcontextprotocol.io) para que un agente de IA escriba [AngelScript](https://www.angelcode.com/angelscript/) que se ejecuta dentro de una aplicación anfitriona, como un juego. Da al agente comprobación de compilación que conoce la API del anfitrión, búsqueda de símbolos, referencias, renombrado y consulta de la API del anfitrión, envolviendo el servidor de lenguaje [angel_lsp](https://github.com/angelscript-tools/angelscript-lsp).

Las aplicaciones anfitrionas registran sus funciones y tipos en C++, así que un modelo no puede conocerlos. El servidor lee el stub `.as.predefined` del anfitrión y dice al agente qué existe, en vez de dejar que invente una API.

Para una skill que enseña el flujo de trabajo, y para instalaciones en un paso en Claude Code, Codex, Gemini CLI y Antigravity, consulta [angelscript-agent-kit](https://github.com/angelscript-tools/angelscript-agent-kit).

## Instalación

Necesitas Node.js 20 o superior. Nada más: la primera vez que se ejecuta, el servidor descarga el servidor de lenguaje `angel_lsp` que envuelve, lo comprueba con `SHA256SUMS` y lo guarda en caché.

Elige la fila que coincide con tu forma de trabajar:

| Usas | Haz esto |
| --- | --- |
| Claude Code, Codex, Gemini CLI o Antigravity, y quieres también la skill | Instala [angelscript-agent-kit](https://github.com/angelscript-tools/angelscript-agent-kit). Añade la skill y este servidor en un paso |
| Claude Code | `claude mcp add angelscript -- npx -y @angelscript-tools/mcp` |
| Codex | `codex mcp add angelscript -- npx -y @angelscript-tools/mcp` |
| Gemini CLI | `gemini mcp add angelscript npx -y @angelscript-tools/mcp` |
| Antigravity | `agy mcp add angelscript npx -y @angelscript-tools/mcp` |
| Claude Desktop | Descarga `angelscript-mcp-<versión>.mcpb` de los [releases](https://github.com/angelscript-tools/angelscript-mcp/releases) y ábrelo. Elige la carpeta de tu proyecto cuando te la pida |
| Cursor | Pon el JSON de abajo en `.cursor/mcp.json` (este proyecto) o `~/.cursor/mcp.json` (todos los proyectos) |
| VS Code (Copilot) | Pon el JSON de abajo en `.vscode/mcp.json`, con la clave `servers` en lugar de `mcpServers` |
| Cualquier otro cliente MCP | Pon el JSON de abajo en su configuración MCP |
| Contenedor | `docker run -i --rm -v "$PWD:/workspace" ghcr.io/angelscript-tools/angelscript-mcp` |

~~~json
{
  "mcpServers": {
    "angelscript": {
      "command": "npx",
      "args": ["-y", "@angelscript-tools/mcp"]
    }
  }
}
~~~

El servidor arranca en la carpeta actual, que trata como raíz del proyecto. Usa `--root <dir>` para elegir otra.

En Windows, si un cliente no puede iniciar `npx`, usa `"command": "cmd"` con `"args": ["/c", "npx", "-y", "@angelscript-tools/mcp"]`.

En ejecuciones no interactivas como `codex exec`, `npx` puede arrancar después del primer turno y faltan las herramientas. Instala una vez con `npm install -g @angelscript-tools/mcp` y registra `angelscript-mcp` como comando en lugar de `npx`.

En Linux, el `angel_lsp` descargado necesita glibc 2.38 o superior (Debian 13, Ubuntu 24.04, Fedora 39 y posteriores). En un sistema más antiguo, consigue o compila `angel_lsp` y pásalo con `--lsp-path`.

## Configurar el proyecto

El servidor lee las claves `angelscript.*` de `.vscode/settings.json` en la raíz del proyecto, el mismo archivo que usa la [extensión de VS Code](https://github.com/angelscript-tools/angelscript-lsp):

~~~json
{
  "angelscript.predefined.active": "${workspaceFolder}/api/game.as.predefined",
  "angelscript.searchDirectories": ["${workspaceFolder}/scripts"],
  "angelscript.modules": [{ "name": "Game", "entry": "${workspaceFolder}/scripts/main.as" }],
  "angelscript.include.implicitExtension": true
}
~~~

Sin un stub el servidor solo comprueba el lenguaje en sí, y `angelscript_project_info` lo avisa.

| Opción | Significado |
| --- | --- |
| `--root <dir>` | Raíz del proyecto. Por defecto, la carpeta actual. |
| `--lsp-path <archivo>` | El ejecutable `angel_lsp`. |
| `--predefined <archivo>` | Stub del anfitrión que sustituye al de `settings.json`. |
| `--rules-file <archivo>` | Archivo de reglas del motor que sustituye al de `settings.json`. |

El servidor busca `angel_lsp` en este orden: `--lsp-path`, la variable `ANGELSCRIPT_LSP_PATH`, el `PATH` y una descarga del release fijado en `package.json`, verificada con `SHA256SUMS` y guardada en la carpeta de caché del usuario.

## Comprueba que funciona

Abre tu proyecto y pide al agente que llame a `angelscript_project_info`. Debe indicar la versión del motor, el stub del anfitrión y los módulos. Si el stub aparece como `none`, sigue [Configurar el proyecto](#configurar-el-proyecto).

## Herramientas

| Herramienta | Uso |
| --- | --- |
| `angelscript_project_info` | Versión del motor, stubs del anfitrión, módulos, archivo de reglas y avisos de configuración. Llámala primero. |
| `angelscript_check` | Comprueba la compilación de archivos, o de todo el espacio de trabajo, y lista errores con línea y columna. |
| `angelscript_host_api` | Busca una función, tipo o enum del anfitrión por parte de su nombre, con documentación y miembros. |
| `angelscript_find_symbol` | Encuentra dónde se declara una clase, función, método o campo; puede devolver su código. |
| `angelscript_find_references` | Lista cada uso de un símbolo, agrupado por archivo con la línea de código. |
| `angelscript_file_outline` | Las clases, funciones y campos de un archivo, con firmas y rangos de líneas. |
| `angelscript_describe_symbol` | Firma y documentación de un símbolo del script o del anfitrión. |
| `angelscript_rename_symbol` | Renombra entre archivos. Primero muestra una vista previa y solo escribe con `apply=true`. |

Nombra un símbolo como `Namespace::Class::member`. Si un nombre es ambiguo o está sobrecargado, pasa `ruta/al/archivo.as:LINEA`. Las rutas son relativas a la raíz del proyecto y las líneas empiezan en 1.

Cada herramienta devuelve Markdown compacto. Pasa `response_format: "json"` para datos estructurados. Los resultados largos se paginan con `limit` y `offset` y se limitan a 20 000 caracteres. Los errores dicen qué falló y sugieren el nombre más cercano:

~~~text
> angelscript_check
2 errors, 2 warnings in 2 files.
scripts/main.as:16:15  warning  W103  Local variable 'e' is never used.
scripts/main.as:16:19  error    E111  Undefined identifier 'Game::SpwnEnemy'.
scripts/main.as:17:25  error    W108  Undeclared identifier 'missingText'.

> angelscript_host_api  query="Spwn"
The host API has no declaration matching 'Spwn'. Did you mean: `Game::SpawnEnemy`? ... Do not invent the function; ask the user.
~~~

Las herramientas leen los archivos del disco, así que el agente edita con sus propias herramientas de archivos y después llama a `angelscript_check`. Solo `angelscript_rename_symbol` con `apply=true` escribe archivos.

## Desarrollo

~~~sh
npm ci
npm run build
ANGELSCRIPT_LSP_PATH=/ruta/a/angel_lsp npm test
npx @modelcontextprotocol/inspector node dist/index.js --root /ruta/al/proyecto
~~~

Consulta [CONTRIBUTING.es.md](CONTRIBUTING.es.md) para las reglas que sigue cada herramienta.

## Soporte

Abre un [issue](https://github.com/angelscript-tools/angelscript-mcp/issues).

## Relacionados

| Proyecto | Uso |
| --- | --- |
| [angelscript-lsp](https://github.com/angelscript-tools/angelscript-lsp) | El servidor de lenguaje que envuelve este servidor, y la extensión de VS Code |
| [angelscript-cli](https://github.com/angelscript-tools/angelscript-cli) | Ejecuta y comprueba scripts sueltos desde el terminal |
| [angelscript-agent-kit](https://github.com/angelscript-tools/angelscript-agent-kit) | Skill e instalaciones en un paso para agentes de IA |
| [angelscript-dap](https://github.com/angelscript-tools/angelscript-dap) | Núcleo del depurador (Debug Adapter Protocol) |
| [angelscript-debugger-example](https://github.com/angelscript-tools/angelscript-debugger-example) | Una aplicación que muestra cómo integrar el depurador |
| [angelscript-jit](https://github.com/angelscript-tools/angelscript-jit) | Compilador JIT opcional |
| [angelscript-engine](https://github.com/angelscript-tools/angelscript-engine) | Builds del SDK con parches para AngelScript 2.20 a 2.39 |
| [tree-sitter-angelscript](https://github.com/angelscript-tools/tree-sitter-angelscript) | Gramática de Tree-sitter que usa el servidor de lenguaje |
| [angelscript-api-dumper](https://github.com/angelscript-tools/angelscript-api-dumper) | Escribe stubs `.as.predefined` desde un motor en ejecución |

## Créditos

| Proyecto | Licencia | Uso |
| --- | --- | --- |
| [AngelScript](https://github.com/anjo76/angelscript) de Andreas Jönsson | zlib | El lenguaje |
| [Model Context Protocol SDK](https://github.com/modelcontextprotocol/typescript-sdk) | MIT | La implementación de MCP |

## Licencia

Este repositorio está bajo la [licencia MIT](../LICENSE).
