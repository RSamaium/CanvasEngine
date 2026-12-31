---
"@canvasengine/compiler": minor
"canvasengine": patch
---

In production with Vite 8, each renderer of PixiJS (WebGL, WebGPU, Canvas) has its own file, and the browser only downloads the one it uses.
