---
"@canvasengine/agent": minor
---

The MCP server has an `export_test` tool: it writes a Vitest test that plays again all that was played since the last `run`, then verifies the conditions you give, such as `state.score == 1` or `#boss gone`.

In a test, `game.expect("state.score == 1")` verifies a condition without playing.

A condition such as `#boss gone` is now met when the boss was already gone before the call. It was refused as an unknown element. A list or an object can be compared too: `state.items == ["key"]`.
