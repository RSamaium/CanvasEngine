---
"@canvasengine/presets": minor
---

`Weather`: thunderstorms. `lightning` is the number of strikes in a minute, with any effect, and `onLightning` tells when to play the thunder. The light is soft and single for the players who ask their system for less motion.

`Weather`: new effects `hail`, `aurora`, `underwater`, `heat`, `bubbles`, and `clear`, which draws nothing. 11 new presets, such as `thunderstorm`, `hailstorm`, `northernLights`, `lagoon` and `desertHeat`. `preset` can be a signal.

`WeatherGround`: a ground which gets wet, with puddles, or white with snow, then dries and melts. `maxSnow` and `maxWetness` limit them: `maxSnow={0}` never makes the ground white. `useGroundLevels()` gives the water and the snow to the game, and `createGroundMask()` keeps the sea of a map out of it.

`WeatherCycle` and `useWeatherCycle()`: a weather which changes by itself, from one state to another, with durations and chances.
