# @canvasengine/presets

## 3.0.0-next.2

### Minor Changes

- 621cc37: `FogOfWar` is drawn by a shader, so **the fog of existing games looks different**. Its cells are no longer visible, its border is soft and irregular, dark clouds move in the unknown parts, and the places appear and fade little by little. New props: `clouds`, `cloudColor`, `edgeNoise` and `fadeTime`. `clouds={0} edgeNoise={0} fadeTime={0}` gives a plain fog with round borders.

  Only the cells around the vision are computed again, so a large map costs less CPU. The answers of the controller do not change. `FogOfWar` is now a container with a mesh, no longer a `Sprite`: it has no `texture`, and takes no place in the layout of its parent.

- 7867d4a: `FogOfWar`: `obstacleMap` gives the tiles which block the vision, such as walls and doors.
- e4feadd: A game only contains the components and the presets it uses: the packages are published as separate files. A small game downloads 14% less JavaScript, and 17% less with `Weather`.

  Each component registers itself when it is imported, which the compiler does for a template. `createComponent(name)` still works with a component which is never imported: the Vite plugin finds these calls and keeps the components. Update `@canvasengine/compiler` with `canvasengine`. Without the plugin, call `registerAllComponents()`. The `autoRegister` option has no effect anymore.

- 37984ce: `Weather`: three props for all the effects, which do nothing by default. `gusts` makes the wind rise and fall, `ambience` colors the scene with the light of the effect (`ambienceColor` to choose it), and `transition` fades from one effect to another. The snow no longer jumps when its wind changes.

  The effects are drawn better, so **the weather of existing games looks different**. The rain leans with the wind and is visible on clear grounds, the snow has several depths and its blizzards blow, the sand has sheets of dust, the embers, the fireflies and the spores have a sharp heart, and there are more leaves, petals and ash, some of them blurred and close to the eye. `maxDrops` is higher in most of the particle presets: give a lower one to draw fewer particles.

  `Weather` takes no place in the layout of its parent: directly in `Canvas`, it covers the scene instead of being put next to the other children.

- 6f08fa1: `Weather`: thunderstorms. `lightning` is the number of strikes in a minute, with any effect, and `onLightning` tells when to play the thunder. The light is soft and single for the players who ask their system for less motion.

  `Weather`: new effects `hail`, `aurora`, `underwater`, `heat`, `bubbles`, and `clear`, which draws nothing. 11 new presets, such as `thunderstorm`, `hailstorm`, `northernLights`, `lagoon` and `desertHeat`. `preset` can be a signal.

  `WeatherGround`: a ground which gets wet, with puddles, or white with snow, then dries and melts. `maxSnow` and `maxWetness` limit them: `maxSnow={0}` never makes the ground white. `useGroundLevels()` gives the water and the snow to the game, and `createGroundMask()` keeps the sea of a map out of it.

  `WeatherCycle` and `useWeatherCycle()`: a weather which changes by itself, from one state to another, with durations and chances.

### Patch Changes

- 145bef3: `DayNightCycle` and `NightAmbient`: `flicker` and `pulse` count the time from the display of the component, and no longer from the opening of the page or the time of the computer. The same game played again gives the same image, which the screenshots of a test need.
- 8639f87: `Fx` without `seed` draws its seed with `Math.random()`, and no longer takes the time of the computer. A game played again with the same `Math.random()`, as `@canvasengine/agent` does, gives the same image, which the screenshots of a test need. For a player, the effects still vary each time.
- 58ff95e: `Weather` and `FogOfWar`: they keep working in a tracked loop when their item is given again with the same key. The snow, the fog, the clouds and the rays stood still, and the fog of war was no longer updated. They also take the new props of the item.

  `Weather`: `effect` can change while the component is mounted, between all the effects, the rain and the particles included. The effect is now drawn inside a container, which receives the display props.

- 562ca86: `preference: 'webgpu'` in `bootstrapCanvas` draws with WebGPU, and uses WebGL when it cannot start. Sprite shadows work with it, and effects written for WebGL only are named in the console.
  - @canvasengine/tiled@3.0.0-next.2

## 3.0.0-next.1

### Patch Changes

- 35fea6b: Include the MIT `LICENSE` file (copyright notice) in every published package.
- a724985: DayNightCycle: the lights stay on their place when the map is smaller than the screen, or when the camera goes past an edge of the map. They were counted from the corner of the filtered area, which starts where the map starts.
- bba55bd: Tilemap: draw the tiles at the right place inside a Pixi render group, such as the world of a `Viewport`. The transform of the group was applied twice.
- 58d6a37: Weather: fog, clouds and snow stay on the ground when the camera of a `Viewport` moves or zooms. The size of the view given to the shaders had the name of a global uniform of PixiJS (`uResolution`), which replaced it with the size of the screen: once zoomed, the pattern slid against the map. The pattern is now counted in world pixels, so it also keeps its size at every zoom.
- Updated dependencies [35fea6b]
- Updated dependencies [bba55bd]
  - @canvasengine/tiled@3.0.0-next.1
  - @canvasengine/tilemap@5.0.3-next.0

## 3.0.0-next.0

### Major Changes

- CanvasEngine v3. Adds the `@canvasengine/3d` package (View3D, Camera3D, Mesh3D, Model3D, lights and shadows, Sprite3D, particles, instances, surfaces, post-processing effects) built on `@pixi/3d`. Array props now track the signals they contain, array signals pass the array itself instead of change records, and the compiler reads bare signals in ternary attributes. `pixi.js` 8.23 or later is required. All v3 packages share one version.

### Patch Changes

- Updated dependencies
  - canvasengine@3.0.0-next.0
  - @canvasengine/tiled@3.0.0-next.0

## 2.6.0

### Minor Changes

- 1d1bf47: Fx presets can fly from a caster to a target. A path with `pathSpace: 'target'` maps its keys to the caster-to-target line (`x`: 0 = caster, 1 = target, `y`: perpendicular, as fractions of the distance), an emitter or recipe with `at: 'target'` is placed on the target, and the target comes from `runtime.spawn(container, preset, { target })`, the `<Fx target>` prop or `trigger.start({ target })`. Triggers, `direction` and `instances` work on the mapped path, and without a target a 200 px reference to the right keeps the preset previewable. `customizeFx` takes the target as a third argument. Existing presets are unchanged.

## 2.5.0

### Minor Changes

- a76df21: Fx presets can describe a whole sequence. Emitters follow a keyframed `path`, emit `backward` / `forward` along its heading, start from another emitter's path with a `trigger`, and are cloned with `instances` (or groups). Five recipes (`charge`, `projectile`, `impact`, `mist`, `circle`) expand into tuned emitters, and `expandFxPreset` resolves everything into plain emitters. Existing presets are unchanged.
