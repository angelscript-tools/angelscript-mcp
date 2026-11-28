# Evaluation

`angelscript.xml` holds ten read-only questions about the project in `fixture/`. Each has one verifiable answer, and answering it takes one or more tool calls: a lookup, a count, a multi-step trace, and a case where the right answer is "no".

To run it, start any MCP client with the server rooted at the fixture, ask each question, and compare the final answer with the `<answer>`:

~~~sh
node dist/index.js --root evals/fixture
~~~

A tool change is good when the answers stay correct and the agent needs fewer calls and tokens. If a question starts to fail, read the transcript: the cause is usually a vague tool description or a result that is too long.

The fixture is fixed on purpose. The integration tests in `test/` use random names instead.
