---
"@canvasengine/agent": patch
---

The `screenshot` tool of the MCP server refuses an argument that does not exist, as the other tools do. It ignored it, and showed the whole page instead of the element.
