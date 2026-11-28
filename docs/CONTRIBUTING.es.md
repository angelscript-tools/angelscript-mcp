# Contribuir

**[English](../CONTRIBUTING.md)** | **[Español](CONTRIBUTING.es.md)**

## Preparación

Necesitas Node.js 20 o superior y un ejecutable `angel_lsp` ([releases](https://github.com/angelscript-tools/angelscript-lsp/releases)).

~~~sh
npm ci
npm run build
ANGELSCRIPT_LSP_PATH=/ruta/a/angel_lsp npm test
~~~

Sin `ANGELSCRIPT_LSP_PATH` se ejecutan las pruebas unitarias y se omiten las de integración.

## Reglas para las herramientas

- Nombra las herramientas `angelscript_<verbo>_<sustantivo>` en snake_case.
- Pide un nombre de símbolo (`Namespace::Class::member`) antes que una posición. Las posiciones de entrada y salida empiezan en 1.
- Devuelve Markdown compacto por defecto y JSON si se pide. Limita el tamaño e indica cómo acotar la consulta.
- Escribe errores que el agente pueda aplicar: di qué falló, sugiere el nombre más cercano y muestra una llamada válida.
- Marca cada herramienta con annotations. Solo la que escribe archivos no es `readOnlyHint`.
- Lee los archivos del disco en cada llamada. Nunca conserves texto que el agente no guardó.
- Escribe los logs solo en stderr. Stdout pertenece al protocolo MCP.

## Pruebas

Añade una prueba en `test/tools.test.ts` por cada cambio de herramienta. El fixture genera identificadores aleatorios, así que una prueba no puede pasar coincidiendo con un nombre fijo. Comprueba que una prueba nueva falla cuando se rompe el comportamiento que cubre.

## Commits

Usa `<tipo>(<ámbito>): <descripción corta en imperativo>` con los tipos `feat`, `fix`, `test`, `perf`, `refactor`, `docs`, `chore`. Actualiza `CHANGELOG.md` en cualquier cambio visible para un usuario.
