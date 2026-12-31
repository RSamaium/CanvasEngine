---
"canvasengine": minor
"@canvasengine/agent": patch
---

`Container` accepts `cacheAsTexture`: its content is drawn once in an image, and again only when something changes inside, or when `cacheKey` changes if you give one.
