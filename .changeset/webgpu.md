---
"canvasengine": minor
"@canvasengine/presets": patch
---

`preference: 'webgpu'` in `bootstrapCanvas` draws with WebGPU, and uses WebGL when it cannot start. Sprite shadows work with it, and effects written for WebGL only are named in the console.
