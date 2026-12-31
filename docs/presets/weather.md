# Weather

<!-- @include: ./_before.md -->

## Overview

`Weather` is an animated overlay preset for:

- rain
- snow
- fog (RPG-style)
- cloud shadows projected on the ground, with an optional overhead cumulus layer
- light rays (god rays), independent from clouds
- thunderstorms, with bolts, flashes and an event for the thunder
- hail, aurora, underwater light and hot air
- ambient particles: volcano embers, ash, autumn leaves, sakura petals, fireflies, magic spores and sandstorms

Two components go with it: [`WeatherGround`](#ground), a ground which gets wet or white, and [`WeatherCycle`](#weather-cycle), a weather which changes by itself.

Rain mode combines three layers of drops, which lean with the wind, with short ground impact splashes. The drops, the splashes and the flakes have a dark side, so they stay visible on a clear ground such as sand or stone.
Rain props are read reactively, including `speed`, `windDirection`, `windStrength`, `density`, `maxDrops`, and `topDown`.

Fog mode is designed for top-down RPG scenes. It combines world-space banks, thin drifting tendrils, and animated clearings instead of applying a uniform screen veil.

It supports static values and reactive signals, can be used inside or outside `Viewport`, and forwards display props like `zIndex` to the container of the effect.

## What Is Included

`@canvasengine/presets` exports:

- `Weather`
- `RAIN_PRESETS`
- `SNOW_PRESETS`
- `FOG_PRESETS`
- `CLOUD_PRESETS`
- `RAYS_PRESETS`
- `VOLCANO_PRESETS`, `AUTUMN_PRESETS`, `AMBIENT_PRESETS`, `DESERT_PRESETS`
- `STORM_PRESETS`, `AURORA_PRESETS`, `UNDERWATER_PRESETS`, `HEAT_PRESETS`
- `WeatherGround`, `useGroundLevels`, `createGroundLevels`, `createGroundMask`
- `WeatherCycle`, `useWeatherCycle`, `createWeatherCycle`, `TEMPERATE_CYCLE`, `WINTER_CYCLE`
- `WEATHER_PRESETS` (every group) and `getWeatherPreset(name)`

## Basic Usage

```html
<Canvas>
  <Weather effect="rain" />
  <Weather effect="snow" />
  <Weather effect="fog" />
  <Weather effect="cloud" />
</Canvas>

<script>
  import { Weather } from '@canvasengine/presets'
</script>
```

## Using Built-in Presets

The simplest way is the `preset` prop. Explicit props override the preset values:

```html
<Canvas>
  <Weather preset="volcanoEmbers" />
  <Weather preset="autumnGust" windDirection={-1} />
</Canvas>
```

`preset` is reactive: give it a signal to go from one preset to another. With `transition`, the last one fades out while the new one fades in.

`effect` is reactive: give it a signal to go from one effect to another, such as from `snow` to `rain`, while the component stays mounted.

You can also spread the values yourself:

```html
<Canvas>
  <Weather
    effect={rainPreset.effect}
    speed={rainPreset.speed}
    windDirection={rainPreset.windDirection}
    windStrength={rainPreset.windStrength}
    density={rainPreset.density}
    maxDrops={rainPreset.maxDrops}
    topDown={true}
  />
</Canvas>

<script>
  import { Weather, RAIN_PRESETS } from '@canvasengine/presets'

  const rainPreset = RAIN_PRESETS.steadyRain
</script>
```

### Preset Names

- Rain: `lightRain`, `steadyRain`, `stormRain`
- Snow: `lightSnow`, `winterSnow`, `blizzardSnow`
- Fog: `rpgMorningMist`, `rpgForestFog`, `rpgSwampFog`, `rpgNightFog`, `rpgHeavyFog`
- Rays: `morningSunRays`, `goldenHourShafts`, `forestLightShafts`, `moonbeams`, `holyRays`, `radiantBeams`
- Cloud: `lightClouds`, `overcastClouds`, `stormClouds`, `goldenHourRays`, `sunnySoftRays`, `sunsetTwinkleRays`, `dramaticCrepuscularRays`, `morningHazeRays`, `naturalClouds`
- Volcano: `volcanoEmbers`, `eruptionEmbers`, `ashfall`
- Seasons: `autumnLeaves`, `autumnGust`, `sakuraPetals`, `sakuraStorm`
- Ambient: `summerFireflies`, `swampFireflies`, `forestSpores`, `enchantedSpores`
- Desert: `dustWind`, `sandstorm`
- Storm: `thunderstorm`, `distantStorm`, `dryLightning`, `hailShower`, `hailstorm`
- Aurora: `northernLights`, `violetAurora`
- Underwater: `lagoon`, `deepSea`
- Heat: `desertHeat`, `lavaHeat`

## Ambient Particles

The `embers`, `ash`, `leaves`, `petals`, `fireflies`, `spores` and `sand` effects render lightweight sprite particles over the visible area. Every particle has its own depth (size, speed and parallax), so the field feels layered. Inside a `Viewport`, particles stay anchored to the world when the camera moves.

| Effect | Behavior |
|------|---------|
| `embers` | Glowing sparks rising, flickering and cooling from yellow to red, with a warm haze and smoke |
| `ash` | Grey flakes tumbling down, with a haze and smoke |
| `leaves` | Three leaf shapes swaying, spinning and flipping in 3D as they fall |
| `petals` | Soft petals drifting and flipping |
| `fireflies` | Wandering glows that blink on and off |
| `spores` | Slow luminous motes floating upward |
| `sand` | Fast grains following the wind, with sheets of dust |
| `bubbles` | Bubbles going up, drawn by `underwater` too |

```html
<Weather
  effect="leaves"
  speed={0.5}
  windDirection={0.6}
  windStrength={0.4}
  density={120}
  maxDrops={90}
  colors={['#6fbf3a', '#9bd14a', '#4e8f2a']}
  particleSize={1.2}
/>
```

- `density` controls how many particles cover a 1280×720 area; `maxDrops` caps the total.
- `windDirection` (`-1` to `1`) and `windStrength` push particles sideways. `sand` follows the sign of `windDirection`.
- `colors` replaces the palette (green leaves, blue embers...).
- `particleSize` multiplies particle sizes.
- `haze` multiplies the background tint, the smoke and the dust of `embers`, `ash` and `sand` (`0` disables them).
- `leaves`, `petals` and `ash` have a few large and blurred particles, close to the eye.

## Viewport and Layering

### Viewport behavior

When `Weather` is placed inside `Viewport`:

- fog, clouds and snow stay on the ground: they keep their place and size when the camera moves or zooms, and only the wind moves them
- rain and rays are drawn on the visible area

`Weather` always covers the visible area. It takes no place in the layout of its parent, so it can be given directly in `Canvas`, next to other components.
- weather resolution tracks visible viewport bounds

The pattern of fog, clouds and snow is counted in world pixels (720 pixels for one unit of `scale`), inside and outside a `Viewport`.

### Draw order (on top of sprites)

Use `sortableChildren` on `Viewport` and a high `zIndex` on `Weather`.

```html
<Canvas>
  <Viewport worldWidth={2048} worldHeight={2048} sortableChildren={true}>
    <Sprite image="back.png" zIndex={1} />
    <Weather effect="fog" zIndex={1000} />
  </Viewport>
</Canvas>
```

## Cloud Shadows and Sun Rays

Cloud mode renders broad, moving shadows on the ground instead of a white atmospheric veil. This makes it visually distinct from fog. It also supports optional sun shafts with directional control and twinkle.

Set `cloudOpacity` above `0` to display the overhead cloud itself. The visible layer renders fluffy cumulus seen from above: billowy edges, bright sunlit tops, blue-grey self-shadowed sides and a silver lining. Each cloud projects its own shadow on the ground, offset along `sunAngle`; `cloudAltitude` controls that offset. Keep `cloudOpacity={0}` for shadow-only weather.

Important behavior:

- rays do not scroll on X over time
- animation is handled by twinkle (`rayTwinkle`, `rayTwinkleSpeed`)

```html
<Weather
  effect="cloud"
  speed={0.12}
  density={0.75}
  height={0.84}
  scale={1.55}
  shadowIntensity={0.38}
  shadowSoftness={0.65}
  cloudOpacity={0.8}
  cloudAltitude={0.62}
  sunIntensity={1.35}
  sunAngle={0.64}
  raySpread={0.8}
  rayTwinkle={1.0}
  rayTwinkleSpeed={1.6}
/>
```

## Light Rays

`effect="rays"` renders animated light shafts on their own, without clouds. It is drawn with an additive blend mode by default.

```html
<Weather preset="forestLightShafts" zIndex={1000} />

<Weather
  effect="rays"
  sunIntensity={1.4}
  sunAngle={0.7}
  rayFan={0.8}
  rayColor="#ffd98b"
  rayDust={0.8}
/>
```

| Prop | Default | Description |
|------|---------|-------------|
| `sunIntensity` | `0.85` | Brightness of the beams |
| `sunAngle` | `0.85` | Direction the light travels, in radians |
| `raySpread` | `1` | Beam width (lower = thinner, more numerous beams) |
| `rayFan` | `0` | `0` = parallel sun shafts, `1` = beams fanning out from a corner |
| `rayLength` | `1` | How far beams travel before fading (`2` = full screen) |
| `rayTwinkle`, `rayTwinkleSpeed` | `0.45`, `1` | Beams breathing independently |
| `rayDust` | `0.6` | Dust motes glittering inside the beams |
| `rayColor` | `'#fff1c7'` | Light color |
| `speed` | `0.5` | Drift speed of the beams |

Presets: `morningSunRays`, `goldenHourShafts`, `forestLightShafts`, `moonbeams`, `holyRays`, `radiantBeams`.

## Gusts, Ambience and Transitions

These props work with all the effects, and do nothing by default:

```html
<Canvas>
  <Viewport worldWidth={2000} worldHeight={2000}>
    <Weather effect={weather} windDirection={-1} gusts={0.6} ambience={0.7} transition={1500} />
  </Viewport>
</Canvas>

<script>
  import { signal } from 'canvasengine'
  import { Weather } from '@canvasengine/presets'

  const weather = signal('snow')
  // later: the snow fades out while the rain fades in
  // weather.set('rain')
</script>
```

- `gusts` makes the wind rise and fall, with calm moments. A gust blows to the side of `windDirection`, or to the right without wind. The fog and the clouds have no wind: they move faster during a gust. The rays do not change.
- `ambience` multiplies what is drawn under the weather by a color: dark and blue under the rain, warm with the rays, dark with the fireflies. Choose another one with `ambienceColor`.
- `transition` fades from one effect to another when `effect` changes. The last effect keeps its own props while it fades out, and the color of the ambience follows.

## Storm

`lightning` is the mean number of strikes in a minute. It works with all the effects, `clear` included:

```html
<Weather preset="thunderstorm" onLightning={thunder} />
<Weather effect="clear" lightning={6} />

<script>
  import { Weather } from '@canvasengine/presets'

  const thunder = ({ delay, power }) => {
    setTimeout(() => playSound('thunder.ogg', { volume: power }), delay)
  }
</script>
```

`onLightning` receives `{ x, y, distance, delay, power, bolt }`: where the lightning falls (in the world, in a `Viewport`), the distance of the storm in meters, the milliseconds before the thunder, its force from `0` to `1`, and whether a bolt is drawn or only its light.

`lightningFlash` is the light on the scene (`0` keeps the bolts only) and `lightningColor` its color.

::: warning Flashing lights
Two strikes are always more than one second apart. When the system of the player asks for less motion (`prefers-reduced-motion`), each strike is a single and soft light. Give the players an option which sets `lightningFlash` to `0` too.
:::

## Hail, Aurora, Underwater and Heat

| Effect | Behavior | Main props |
|------|---------|---------|
| `clear` | Draws nothing: a clear sky to go to with `transition` | |
| `hail` | Stones which fall, bounce on the ground and melt | `speed`, `density`, `maxDrops`, `particleSize`, wind |
| `aurora` | Curtains of light at the top of the view, better on a dark scene (`ambience`) | `speed`, `height`, `sunIntensity`, `colors` (low and high color) |
| `underwater` | Color of the water, light of the surface on the ground, waves and bubbles | `speed`, `haze` (color of the water), `sunIntensity` (light), `colors` (water), `density` (bubbles) |
| `heat` | Hot air which moves the image | `speed`, `density` (force: `120` is normal) |

`heat` and `underwater` put a filter on the `Viewport` around the weather, or on its parent: everything in it moves. Keep the HUD out of it.

## Ground

`WeatherGround` draws what the weather leaves on the ground. The rain makes it darker then draws puddles, the snow covers it little by little, then everything dries and melts. Put it above the map and under the characters:

```html
<Viewport worldWidth={1920} worldHeight={1280} sortableChildren={true}>
  <Sprite image="map.png" zIndex={0} />
  <WeatherGround effect={weather} mask={mask} zIndex={1} />
  <Hero />
  <Weather effect={weather} zIndex={5000} />
</Viewport>

<script>
  import { signal } from 'canvasengine'
  import { Weather, WeatherGround, createGroundMask } from '@canvasengine/presets'

  const weather = signal('rain')
  let ready = null
  const mask = () => ready
  createGroundMask('map.png').then((value) => { ready = value })
</script>
```

| Prop | Default | Description |
|------|---------|-------------|
| `effect` | `'clear'` | Effect of the weather above the ground |
| `intensity` | `1` | `2` fills the ground twice as fast |
| `fillTime` | `30` | Seconds of rain or snow to fill the ground |
| `dryTime` | `60` | Seconds to dry or to melt |
| `maxSnow` | `1` | The most snow on the ground: `0` for none, `0.2` for some patches, `0.4` for more than half of the ground, `1` to cover everything |
| `maxWetness` | `1` | The most water on the ground: `0` for a dry ground, `0.3` for a wet ground without puddles, `1` for all the puddles |
| `wetness`, `snow` | `0` | Water and snow at the start, from `0` to `1` |
| `levels` | - | Levels made by `useGroundLevels()`, used instead of the ones above |
| `puddles` | `1` | Amount of puddles, `0` for none |
| `snowOpacity` | `0.8` | How much the snow hides the map. It only changes the drawing: use `maxSnow` to limit the snow itself |
| `skyColor` | `'#a9c3e0'` | Color of the sky in the puddles |
| `mask` | - | Where the ground is: an image of the size of the map (red: touched by the weather, green: puddles), or the result of `createGroundMask()` |

### Snow without a white ground

The snow does not have to cover the map. `Weather` alone never changes the ground: only `WeatherGround` does, up to `maxSnow` and `maxWetness`.

```html
<!-- Flakes only -->
<Weather preset="winterSnow" />

<!-- Puddles under the rain, but never a white ground -->
<WeatherGround effect={weather} maxSnow={0} />

<!-- Some patches of snow, and a wet ground without puddles -->
<WeatherGround effect={weather} maxSnow={0.2} maxWetness={0.3} />
```

Both can be signals. With a lower limit, the snow melts and the ground dries little by little. They are options of `useGroundLevels()` too: with `levels`, give them there and not to `WeatherGround`.

### Mask

Without a `mask`, everything drawn under it is touched, the sea and the roofs too. `createGroundMask(image, options)` makes one from the colors of the map: no weather on the water, no puddles on the grass. It takes the blue roofs for water, and does not know the other roofs. Use `accept` to correct it:

```js
const mask = await createGroundMask('town.png', {
  accept: ({ surface }, x, y) => isRoof(x, y) ? { cover: 1, puddles: 0 } : surface !== 'water',
})
```

### Use the ground in the game

`useGroundLevels()` gives the water and the snow to the game:

```js
const ground = useGroundLevels({ effect: weather, fillTime: 20 })
const surface = computed(() => ground.snow() > 0.5 ? 'snow' : 'ground') // for groundCaster
// <WeatherGround levels={ground} effect={weather} />
```

## Weather Cycle

`WeatherCycle` is a `Weather` which changes by itself:

```html
<WeatherCycle states={TEMPERATE_CYCLE} transition={5000} />
```

Each state has a weather, a duration, and the states which can follow with their chances:

```html
<Viewport worldWidth={2000} worldHeight={2000}>
  <WeatherGround effect={cycle.effect} />
  <WeatherCycle cycle={cycle} onLightning={thunder} />
</Viewport>

<script>
  import { WeatherCycle, WeatherGround, useWeatherCycle } from '@canvasengine/presets'

  const cycle = useWeatherCycle({
    states: {
      clear: { duration: [60, 180], next: { rain: 1 } },
      rain: { weather: 'steadyRain', duration: [40, 90], next: { storm: 1, clear: 3 } },
      storm: { weather: { effect: 'rain', speed: 1.5, lightning: 12 }, duration: 45, next: 'rain' },
    },
    start: 'clear',
    onChange: (state) => console.log(state),
  })
</script>
```

- `cycle.state()` and `cycle.next()` are signals: announce the rain before it comes.
- `cycle.setState('storm')` changes the weather at once, for a scene of the story. The cycle goes on after it, unless you call `cycle.pause()`.
- `cycle.setSpeed(2)`, `cycle.pause()`, `cycle.resume()`, `cycle.remaining()` (seconds).
- `random` gives the numbers: the same ones make the same weather, for all the players of a game for example.
- `createWeatherCycle()` is the same without the ticker: call `advance(deltaMs)` yourself.
- `WeatherCycle` takes the options of the cycle too, instead of `cycle`. Its other props go to `Weather`, but `speed`, which is the one of the cycle. `transition` is `5000` by default.

## Dynamic Control with Signals

```html
<Canvas>
  <Weather
    effect={effectType}
    speed={speed}
    density={density}
    sunIntensity={sunIntensity}
    rayTwinkle={rayTwinkle}
  />
</Canvas>

<script>
  import { Weather } from '@canvasengine/presets'
  import { signal } from 'canvasengine'

  const effectType = signal('cloud')
  const speed = signal(0.12)
  const density = signal(0.75)
  const sunIntensity = signal(1.2)
  const rayTwinkle = signal(0.8)
</script>
```

## Props

| Prop | Type | Default | Used by | Description |
|------|------|---------|---------|-------------|
| `preset` | `string \| object \| Signal` | - | all | Built-in preset name (or values object) applied under the other props |
| `effect` | `string \| Signal<string>` | `'rain'` | all | `'rain'`, `'snow'`, `'fog'`, `'cloud'`, `'rays'`, `'embers'`, `'ash'`, `'leaves'`, `'petals'`, `'fireflies'`, `'spores'`, `'sand'`, `'bubbles'`, `'hail'`, `'aurora'`, `'underwater'`, `'heat'`, `'clear'` |
| `speed` | `number \| Signal<number>` | `0.5` | all | Movement/fall speed |
| `windDirection` | `number \| Signal<number>` | `0.0` | rain/snow/particles | Horizontal wind direction |
| `windStrength` | `number \| Signal<number>` | `0.2` | rain/snow/particles | Wind influence |
| `density` | `number \| Signal<number>` | `120.0` | all | Particle density or fog/cloud intensity |
| `maxDrops` | `number \| Signal<number>` | `80.0` | rain/snow/particles | Rain impact cap / snowflake cap / particle cap |
| `colors` | `string[] \| Signal<string[]>` | effect palette | particles | Custom particle palette |
| `particleSize` | `number \| Signal<number>` | `1` | particles | Particle size multiplier |
| `haze` | `number \| Signal<number>` | `1` | embers/ash/sand | Background haze multiplier |
| `topDown` | `boolean \| Signal<boolean>` | `true` | rain | Spreads impacts across the visible map. Use `false` to keep impacts near the bottom ground line |
| `height` | `number \| Signal<number>` | `1.0` | fog/cloud | Bank fullness (`0` = sparse, `1` = full) |
| `scale` | `number \| Signal<number>` | `2.0` | fog/cloud | Noise scale |
| `fogOpacity` | `number \| Signal<number>` | `0.38` | fog | Maximum opacity of dense fog banks (`0` to `0.72`) |
| `fogSoftness` | `number \| Signal<number>` | `0.7` | fog | Fog-bank edge softness (`0` to `1`) |
| `shadowIntensity` | `number \| Signal<number>` | `0.38` | cloud | Ground-shadow opacity (`0` to `0.65`) |
| `shadowSoftness` | `number \| Signal<number>` | `0.65` | cloud | Shadow edge softness (`0` to `1`) |
| `cloudOpacity` | `number \| Signal<number>` | `0` | cloud | Visible overhead-cloud opacity (`0` keeps shadow-only rendering; maximum `0.95`) |
| `cloudAltitude` | `number \| Signal<number>` | `0.55` | cloud | Separation between the visible cloud and its projected shadow (`0` to `1`) |
| `sunIntensity` | `number \| Signal<number>` | `0.85` | cloud | Sun ray intensity |
| `sunAngle` | `number \| Signal<number>` | `0.85` | cloud | Sun direction angle (radians) |
| `raySpread` | `number \| Signal<number>` | `1.0` | cloud | Ray spread width |
| `rayTwinkle` | `number \| Signal<number>` | `0.45` | cloud | Twinkle amount |
| `rayTwinkleSpeed` | `number \| Signal<number>` | `1.0` | cloud | Twinkle speed |
| `gusts` | `number \| Signal<number>` | `0` | all but rays | Force added to the wind by the gusts (`0` = steady wind) |
| `ambience` | `number \| Signal<number>` | `0` | all | How much the light of the effect colors the scene (`0` to `1`) |
| `ambienceColor` | `string \| number \| Signal` | color of the effect | all | Light color |
| `transition` | `number \| Signal<number>` | `0` | all | Milliseconds to fade from one effect, or one preset, to another |
| `lightning` | `number \| Signal<number>` | `0` | all | Mean number of strikes in a minute |
| `lightningFlash` | `number \| Signal<number>` | `0.7` | all | Light of the strikes on the scene (`0` to `1`) |
| `lightningColor` | `string \| number \| Signal` | `'#cfdcff'` | all | Color of the lightning |
| `onLightning` | `(strike) => void` | - | all | Called at each strike |
| `resolution` | `[number, number] \| Signal<[number, number]>` | auto | all | Override internal resolution |

### Forwarded display props

`Weather` forwards extra props to `Mesh` (for example: `zIndex`, `alpha`, `blendMode`, `visible`, `x`, `y`, etc.).

## Recommended Ranges

- Rain/Snow `density`: `80` to `320`
- Particle effects `density`: `60` to `320` (`maxDrops` `60` to `400`)
- Fog `density`: `0.6` to `1.5`
- Fog `height`: `0.4` to `0.7`
- Fog `fogOpacity`: `0.3` to `0.65`
- Fog `fogSoftness`: `0.6` to `0.85`
- Cloud `density`: `0.5` to `1.3`
- Cloud `shadowIntensity`: `0.3` to `0.6`
- Cloud `shadowSoftness`: `0.5` to `0.85`
- Cloud `cloudOpacity`: `0.65` to `0.9` when visible
- Cloud `cloudAltitude`: `0.35` to `0.75`
- Cloud `sunIntensity`: `0.1` to `1.5`
- Cloud `raySpread`: `0.68` to `1.35`
- Cloud `rayTwinkle`: `0.0` to `1.0` (or more for stylized effects)

## Troubleshooting

### I don't see the weather

- increase `density`
- ensure `effect` matches props (e.g. cloud rays need `effect="cloud"`)
- if inside `Viewport`, set `sortableChildren={true}` and `Weather zIndex` high enough

### Fog/cloud should move with camera

- place `Weather` inside `Viewport`
- do not override `resolution` with unrelated values unless needed

### Rays should not drift sideways

- current cloud implementation keeps ray pattern stable in X and animates via twinkle controls
