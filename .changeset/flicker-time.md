---
"@canvasengine/presets": patch
---

`DayNightCycle` and `NightAmbient`: `flicker` and `pulse` count the time from the display of the component, and no longer from the opening of the page or the time of the computer. The same game played again gives the same image, which the screenshots of a test need.
