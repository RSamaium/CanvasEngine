---
"@canvasengine/agent": minor
---

The agent can draw with the graphics card of the computer: `--gpu` for the MCP server, `gpu: true` in `run` for a test. Heavy shaders are much faster, and a game with `preference: 'webgpu'` really uses WebGPU. `run` tells what draws the game, and warns when no graphics card can be used.

The default does not change: the processor draws, with the same result on every computer.
