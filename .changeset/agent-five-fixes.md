---
"@canvasengine/agent": minor
---

`check` and `describe` know the components of `@canvasengine/presets`: a wrong prop of `Weather`, or a name the package does not export, is reported.

A slow game is no longer taken for an infinite loop and closed. It plays the frames it can in three quarters of the timeout, then the answer gives `framesLeft` and a `warning`. In a test, the call fails and the game stays open. New options: `--timeout` for the MCP server, and `maxDuration` for `createDriver()`.

`changed` lists the state first, then the elements with an `id`, then the others: when there are too many changes, an element that was removed is no longer hidden by the ones that move.

`problems` reports any prop that is `NaN`, such as `width`, and not only the positions. `Date()` without `new` works on a page driven by the agent.
