---
"canvasengine": patch
"@canvasengine/agent": patch
---

The agent waits for the libraries the engine downloads when an element needs them. Just after `run`, an element placed by the layout could be missing from the image.
