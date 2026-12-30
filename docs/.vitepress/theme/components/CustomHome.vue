<template>
  <div class="ce-home">
    <header class="ce-bar ce-wrap">
      <a href="/" class="ce-logo"><img src="/logo.png" alt="CanvasEngine" width="172" height="44" /></a>
      <nav class="ce-nav" aria-label="Main">
        <a href="#agent">Agent</a>
        <a href="#systems">Systems</a>
        <a href="/get_started/installation">Docs</a>
        <a class="ce-wide" href="https://discord.gg/W38yDyGfwC">Discord</a>
        <a class="ce-wide" href="https://github.com/RSamaium/CanvasEngine">GitHub</a>
      </nav>
    </header>

    <main>
      <section class="ce-hero ce-wrap">
        <div class="ce-intro">
          <h1>The 2D game engine your agent can play</h1>
          <div class="ce-pitch">
            <p>Reactive components and ready-made game systems, built on PixiJS. Your AI agent writes the game, then plays it to check that it works.</p>
            <div class="ce-actions">
              <a href="#start" class="ce-button">Create a game</a>
              <a href="/get_started/start" class="ce-button is-quiet">Read the guide</a>
            </div>
          </div>
        </div>
        <AgentDemo />
      </section>

      <section class="ce-reactive ce-section ce-wrap">
        <div>
          <h2>Change a value, the world follows</h2>
          <p class="ce-text">A scene is a <code>.ce</code> component. Its props accept signals, so you never copy your state to the screen by hand. Move the hour to see it.</p>
          <pre class="ce-code" tabindex="0" aria-label="Example component"><b>&lt;Viewport&gt;</b>
  <b>&lt;Sprite</b> image="town.webp" <b>/&gt;</b>
  <b>&lt;Sprite</b> image="hero.png" controls={keys} <b>/&gt;</b>
  <b>&lt;DayNightCycle</b> time={time} lights={lamps} <b>/&gt;</b>
<b>&lt;/Viewport&gt;</b>
<b>&lt;Text</b> text={label} <b>/&gt;</b>

<b>&lt;script&gt;</b>
  const time = signal(<mark>{{ hour }}</mark>)
  const label = computed(() =&gt; `${time()}:00`)
<b>&lt;/script&gt;</b></pre>
        </div>
        <div>
          <div class="ce-picture is-mirrored">
            <img v-for="picture in dayPictures" :key="picture.image" :src="picture.image" :alt="picture.shown ? picture.alt : ''" :class="{ 'is-shown': picture.shown }" />
            <span class="ce-hour">{{ hour }}:00</span>
          </div>
          <label class="ce-slider">
            Hour of the day
            <input v-model.number="hour" type="range" min="12" max="23" />
          </label>
        </div>
      </section>

      <section id="systems" class="ce-section ce-wrap">
        <div class="ce-heading">
          <h2>The hard parts of a game are already written</h2>
          <p>Drop a system in your scene and set its props. Start from 39 weather presets and 55 effects, then change what you want.</p>
        </div>
        <div class="ce-systems">
          <div class="ce-choices">
            <button v-for="(item, index) in systems" :key="item.name" type="button" :aria-pressed="index === systemIndex" @click="systemIndex = index">{{ item.name }}</button>
          </div>
          <div class="ce-preview">
            <div class="ce-picture">
              <img v-for="(item, index) in systems" :key="item.image" :src="item.image" :alt="index === systemIndex ? item.alt : ''" :class="{ 'is-shown': index === systemIndex }" loading="lazy" />
            </div>
            <div class="ce-caption">
              <p>{{ system.text }} <a :href="system.link">Read more</a></p>
              <code>{{ system.code }}</code>
            </div>
          </div>
        </div>
        <p class="ce-text ce-also">Also included: <a href="/presets/tilemap">Tiled maps</a>, a <a href="/components/viewport">camera</a>, <a href="/presets/fog-of-war">fog of war</a>, keyboard, gamepad and touch <a href="/directives/controls">controls</a>, <a href="/directives/drag">drag and drop</a>, <a href="/directives/sound">sound</a>, and <a href="/components/dom-container">HTML interfaces</a> over the canvas.</p>
      </section>

      <section id="agent" class="ce-agent">
        <div class="ce-wrap">
          <div class="ce-heading">
            <h2>Code that compiles can still be a broken game</h2>
            <p>CanvasEngine Agent is a remote control for your game. The agent sees the scene, plays it, and fixes what it finds before you open the browser.</p>
          </div>

          <div class="ce-powers">
            <article v-for="power in powers" :key="power.tool" :class="`is-${power.tool}`">
              <h3>{{ power.title }}</h3>
              <p>{{ power.text }}</p>
              <pre tabindex="0" :aria-label="`Example of ${power.tool}`"><b>{{ power.tool }}</b> {{ power.input }}
{{ power.output }}</pre>
            </article>
          </div>

          <div class="ce-entries">
            <div>
              <h3>Use the same tools wherever you work</h3>
              <div class="ce-choices">
                <button v-for="(item, index) in entries" :key="item.name" type="button" :aria-pressed="index === entryIndex" @click="entryIndex = index">{{ item.name }}</button>
              </div>
            </div>
            <div class="ce-entry">
              <p>{{ entry.text }}</p>
              <pre tabindex="0" aria-label="Code example">{{ entry.code }}</pre>
              <a :href="entry.link">Read the documentation</a>
            </div>
          </div>
        </div>
      </section>

      <section class="ce-layers ce-section ce-wrap">
        <div>
          <h2>PixiJS draws. You make the game.</h2>
          <p class="ce-text">CanvasEngine adds what a renderer leaves to you. It is an npm package in a Vite and TypeScript project: no editor, no export step.</p>
        </div>
        <dl>
          <div v-for="layer in layers" :key="layer.name" :style="{ background: layer.color, color: layer.text }">
            <dt>{{ layer.name }}</dt>
            <dd>{{ layer.role }}</dd>
          </div>
        </dl>
      </section>

      <section id="start" class="ce-start ce-section ce-wrap">
        <h2>Give your agent a game to make</h2>
        <p class="ce-text">The starter comes with CanvasEngine Agent already set up. Open the folder in Claude Code and describe your game.</p>
        <div class="ce-command">
          <code>{{ COMMAND }}</code>
          <button type="button" class="ce-button" @click="copy">{{ copyLabel }}</button>
        </div>
      </section>
    </main>

    <footer class="ce-footer">
      <div class="ce-nav ce-wrap">
        <span>CanvasEngine, MIT license</span>
        <a href="/get_started/installation">Docs</a>
        <a href="https://github.com/RSamaium/CanvasEngine">GitHub</a>
        <a href="https://discord.gg/W38yDyGfwC">Discord</a>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import '@fontsource-variable/urbanist'
import '@fontsource-variable/jetbrains-mono'
import { computed, ref } from 'vue'
import AgentDemo from './home/AgentDemo.vue'

const COMMAND = 'npx degit RSamaium/CanvasEngine/starter my-game'

const hour = ref(19)
const dayPictures = computed(() => [
  { image: '/showcase/town-autumn.webp', alt: 'The village in the afternoon', shown: hour.value < 18 },
  { image: '/showcase/town-dusk.webp', alt: 'The village at dusk, with its street lamps lit', shown: hour.value >= 18 && hour.value < 21 },
  { image: '/showcase/town-night.webp', alt: 'The village at night, lit by its street lamps', shown: hour.value >= 21 },
])

const systems = [
  { name: 'Weather', image: '/showcase/forest-rays.webp', alt: 'Rays of light across a forest', code: '<Weather effect="rays" />', link: '/presets/weather', text: 'Rain, snow, fog, clouds, rays of light and falling leaves.' },
  { name: 'Day and night', image: '/showcase/town-dusk.webp', alt: 'The village at dusk with its street lamps lit', code: '<DayNightCycle time={time} />', link: '/presets/day-night', text: 'The light follows the hour, and lamps turn on in the evening.' },
  { name: 'Spells and attacks', image: '/showcase/fx-holy.webp', alt: 'A pillar of light striking the forest', code: '<Fx name="holyPillar" />', link: '/presets/fx', text: 'Slashes, explosions, auras and status effects, in any color.' },
  { name: 'Combined systems', image: '/showcase/fx-sigil.webp', alt: 'A mage in a glowing circle in the dark village', code: '<Fx name="summonSigil" />', link: '/presets/fx', text: 'Everything works together: here, a spell inside the night light.' },
  { name: 'Shadows', image: '/showcase/shadows.webp', alt: 'Characters casting shadows away from two lights', code: '<SpriteShadows lights={lamps} />', link: '/presets/sprite-shadows', text: 'Each sprite casts its own shape, away from the sun or a lamp.' },
  { name: 'Water, grass and sand', image: '/showcase/beach.webp', alt: 'Characters wading in the sea near a beach', code: '<Sprite groundCaster={ground} />', link: '/presets/ground-effects', text: 'Characters sink into the water and disappear in tall grass.' },
  { name: 'Footprints', image: '/showcase/footprints.webp', alt: 'A cat leaving paw prints in the snow', code: '<Sprite footprintCaster={paws} />', link: '/presets/footprints', text: 'Boots, paws and hooves leave prints that fade with time.' },
]
const systemIndex = ref(0)
const system = computed(() => systems[systemIndex.value])

const powers = [
  {
    tool: 'inspect',
    title: 'It sees the scene',
    text: 'Names, positions, texts and props come from the engine itself. No guessing from pixels.',
    input: '{}',
    output: 'e7 Sprite#hero at 400,340\ne8 Text#score "Score 1"\ne9 Sprite#enemy INVALID x=NaN',
  },
  {
    tool: 'act',
    title: 'It plays like a user',
    text: 'It presses keys, clicks, drags and types. Each action answers with what changed and what broke.',
    input: '{ action: "press", key: "right" }',
    output: '#hero: x 100 -> 400\nstate.score: 0 -> 1\n#coin: visible true -> false',
  },
  {
    tool: 'step',
    title: 'It controls the time',
    text: 'The game waits while the agent thinks. The same steps give the same result, so a bug can be replayed.',
    input: '{ frames: 60 }',
    output: 'exactly one second of game,\nas fast as your computer\ncan play it',
  },
]

const entries = [
  {
    name: 'Claude Code or Cursor',
    text: 'It works with any MCP client. The agent starts your game in its own browser. Your Vite configuration does not change.',
    link: '/agent/mcp',
    code: `// .mcp.json
{
  "mcpServers": {
    "canvasengine": {
      "command": "node",
      "args": ["node_modules/@canvasengine/agent/dist/mcp.js"]
    }
  }
}`,
  },
  {
    name: 'Your tests',
    text: 'Play the game from Vitest, in a real browser, and check the result.',
    link: '/agent/testing',
    code: `const game = await run("src/game.ce")

const before = await game.get("#hero")
await game.press("right", { frames: 30 })
const after = await game.get("#hero")

expect(after.x).toBeGreaterThan(before.x)
expect(await game.errors()).toEqual([])`,
  },
  {
    name: 'The console',
    text: 'Add the plugin to your dev server, then drive the game by hand.',
    link: '/agent/',
    code: `$game.pause()
console.log($game.outline())

await $game.press("right", { frames: 30 })
$game.get("#hero").x

$game.resume()`,
  },
  {
    name: 'Your own agent, in the page',
    text: 'Build a studio with a chat beside the game, and give the tools to the model of your choice. The demo at the top of this page drives its game this way.',
    link: '/agent/browser',
    code: `import { createDriver, tools } from "@canvasengine/agent"

const driver = createDriver()
await bootstrapCanvas(root, App)

// When the model asks for a tool
await tools.act.execute(driver, {
  action: "press", key: "right"
})`,
  },
]
const entryIndex = ref(0)
const entry = computed(() => entries[entryIndex.value])

const layers = [
  { name: 'Agent', role: 'Plays the game and checks it', color: '#f59241', text: '#1b272d' },
  { name: 'Systems', role: 'Weather, light, shadows, effects, maps', color: '#62c67b', text: '#1b272d' },
  { name: 'Components', role: 'Signals, templates, layout, controls, sound', color: '#4fc0dc', text: '#1b272d' },
  { name: 'PixiJS v8', role: 'Fast 2D rendering in the browser', color: '#33434b', text: '#fff' },
]

const copyLabel = ref('Copy')
async function copy() {
  try {
    await navigator.clipboard.writeText(COMMAND)
    copyLabel.value = 'Copied'
  } catch {
    copyLabel.value = 'Select it'
  }
  setTimeout(() => { copyLabel.value = 'Copy' }, 2000)
}
</script>

<style>
.ce-home {
  --ink: #1b272d;
  --slate: #26353d;
  --mist: #e8eff0;
  --orange: #f59241;
  --green: #62c67b;
  --mono: 'JetBrains Mono Variable', monospace;
  overflow: hidden;
  font-family: 'Urbanist Variable', sans-serif;
  font-size: 19px;
  font-weight: 500;
  line-height: 1.5;
  color: var(--ink);
  background: #f1f5f5;
}

.ce-home h1,
.ce-home h2,
.ce-home h3 { font-weight: 800; text-wrap: balance; }
.ce-home h1 { flex: 1 1 560px; max-width: 740px; font-size: clamp(44px, 6.2vw, 80px); line-height: 1; letter-spacing: -0.03em; }
.ce-home h2 { font-size: clamp(34px, 4vw, 52px); line-height: 1.05; letter-spacing: -0.025em; }
.ce-home h3 { font-weight: 700; line-height: 1.15; }
.ce-home code,
.ce-home pre { font-family: var(--mono); }
.ce-home pre { overflow-x: auto; }
.ce-home button { font-family: inherit; font-size: inherit; }
.ce-home a { color: #0a6078; text-decoration: underline; text-underline-offset: 3px; }
.ce-home a:hover { color: var(--ink); }
.ce-home :is(a, button, input, pre, [tabindex]):focus-visible { outline: 3px solid #32b4d4; outline-offset: 3px; }

.ce-wrap { box-sizing: border-box; width: 100%; max-width: 1288px; padding-inline: 24px; margin-inline: auto; }
.ce-section { padding-top: 128px; }
.ce-text { max-width: 620px; margin-top: 18px; }

.ce-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 32px; padding-block: 18px; }
.ce-logo img { width: 172px; height: 44px; object-fit: contain; }
.ce-nav { display: flex; flex-wrap: wrap; align-items: center; gap: 0 28px; font-size: 17px; }
.ce-home .ce-nav a { padding: 12px 0; font-weight: 600; color: var(--ink); text-decoration: none; }
.ce-home .ce-nav a:hover { text-decoration: underline; text-underline-offset: 6px; }

.ce-hero { padding-top: 40px; }
.ce-intro,
.ce-heading { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 20px 56px; }
.ce-pitch { display: flex; flex: 1 1 320px; flex-direction: column; gap: 20px; max-width: 430px; }
.ce-heading h2 { flex: 1 1 480px; max-width: 640px; }
.ce-heading p { flex: 1 1 320px; max-width: 430px; }
.ce-actions { display: flex; flex-wrap: wrap; gap: 12px; }

.ce-home .ce-button {
  padding: 11px 22px;
  font-weight: 700;
  color: var(--ink);
  text-align: center;
  text-decoration: none;
  background: var(--orange);
  border: 2px solid var(--orange);
  border-radius: 20px 5px 20px 5px;
}
.ce-home .ce-button:hover { background: #ffa65c; border-color: #ffa65c; }
.ce-home .ce-button.is-quiet { background: none; border-color: var(--ink); border-radius: 5px 20px 5px 20px; }
.ce-home .ce-button.is-quiet:hover { background: #fff; }

.ce-picture { position: relative; aspect-ratio: 1256 / 836; overflow: hidden; background: #33434b; border-radius: 56px 10px 56px 10px; }
.ce-picture.is-mirrored { border-radius: 10px 56px 10px 56px; }
.ce-picture img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity 0.45s ease; }
.ce-picture img.is-shown { opacity: 1; }

.ce-reactive { display: flex; flex-wrap: wrap; align-items: center; gap: 48px 64px; }
.ce-reactive > :first-child { flex: 1 1 420px; min-width: 0; }
.ce-reactive > :last-child { flex: 1 1 480px; min-width: 0; }
.ce-reactive .ce-text { max-width: 520px; }
.ce-text code { font-size: 17px; font-weight: 600; }
.ce-code { padding: 26px 28px; margin-top: 28px; font-size: 15px; line-height: 1.75; background: #fff; border-radius: 36px 8px 36px 8px; }
.ce-code b { font-weight: 400; color: #0a6078; }
.ce-code mark { padding: 1px 5px; font-weight: 700; color: inherit; background: #ffd9b8; }
.ce-hour { position: absolute; top: 20px; left: 24px; padding: 11px 16px; font-size: 24px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1; color: #fff; background: var(--ink); border-radius: 16px 4px 16px 4px; }
.ce-slider { display: block; margin-top: 20px; font-weight: 700; }
.ce-slider input { display: block; width: 100%; height: 44px; cursor: pointer; accent-color: #d9691a; }

.ce-choices { display: flex; flex-direction: column; gap: 4px; }
.ce-choices button { min-height: 50px; padding: 8px 20px; font-weight: 700; text-align: left; border-radius: 20px 5px 20px 5px; }

.ce-systems { display: flex; flex-wrap: wrap-reverse; gap: 32px 40px; margin-top: 40px; }
.ce-systems .ce-choices { flex: 1 1 300px; min-width: 0; }
.ce-systems .ce-choices button { flex: 1 1 auto; font-size: 22px; letter-spacing: -0.01em; }
.ce-systems .ce-choices button:hover { background: #dfe8e9; }
.ce-systems .ce-choices button[aria-pressed='true'] { color: #fff; background: var(--ink); }
.ce-preview { flex: 999 1 600px; min-width: 0; }
.ce-caption { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 28px; min-height: 84px; margin-top: 18px; }
.ce-caption p { flex: 1 1 300px; }
.ce-caption code { font-size: 15px; font-weight: 600; color: #0a6078; overflow-wrap: anywhere; }
.ce-also { max-width: 820px; margin-top: 28px; }

.ce-agent { padding-block: 112px; margin-top: 128px; color: var(--mist); background: var(--ink); }
.ce-agent h2 { max-width: 700px; font-size: clamp(40px, 5.4vw, 70px); line-height: 1; color: #fff; }
.ce-home .ce-agent a { color: #7fd3e8; }
.ce-home .ce-agent a:hover { color: #fff; }
.ce-agent pre { padding: 22px; font-size: 14px; line-height: 1.7; background: var(--slate); }
.ce-powers { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: 48px 40px; margin-top: 72px; }
.ce-powers article { --tool: #7ed694; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.ce-powers .is-act { --tool: #ffb273; }
.ce-powers .is-step { --tool: #7fd3e8; }
.ce-powers h3 { font-size: 28px; color: var(--tool); }
.ce-powers p { flex: 1 0 auto; }
.ce-powers pre { white-space: pre-wrap; overflow-wrap: anywhere; border-radius: 28px 6px 28px 6px; }
.ce-powers b { font-weight: 600; color: var(--tool); }

.ce-entries { display: flex; flex-wrap: wrap; gap: 36px 64px; padding-top: 56px; margin-top: 88px; border-top: 1px solid #43555e; }
.ce-entries > :first-child { flex: 1 1 320px; min-width: 0; }
.ce-entries h3 { margin-bottom: 20px; font-size: 32px; color: #fff; }
.ce-entries .ce-choices { margin-left: -20px; }
.ce-entries .ce-choices button { font-weight: 600; }
.ce-entries .ce-choices button:hover { background: var(--slate); }
.ce-entries .ce-choices button[aria-pressed='true'] { color: var(--ink); background: #7fd3e8; }
.ce-entry { flex: 999 1 520px; min-width: 0; }
.ce-entry p { min-height: 58px; }
.ce-entry pre { min-height: 286px; padding: 28px; margin-block: 16px; font-size: 15px; border-radius: 8px 40px 8px 40px; }

.ce-layers { display: flex; flex-wrap: wrap; gap: 40px 64px; }
.ce-layers > :first-child { flex: 1 1 340px; }
.ce-layers dl { display: flex; flex: 999 1 520px; flex-direction: column; gap: 6px; min-width: 0; }
.ce-layers dl > div { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 24px; padding: 18px 28px; border-radius: 8px; }
.ce-layers dl > :first-child { border-top-left-radius: 36px; }
.ce-layers dl > :last-child { border-bottom-right-radius: 36px; }
.ce-layers dt { flex: 0 0 150px; font-size: 24px; font-weight: 800; }
.ce-layers dd { flex: 1 1 260px; margin: 0; }

.ce-start { padding-bottom: 96px; }
.ce-start h2 { font-size: clamp(40px, 5.4vw, 70px); line-height: 1; }
.ce-command { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px 24px; padding: 22px 24px 22px 32px; margin-top: 32px; background: #fff; border-radius: 40px 8px 40px 8px; }
.ce-command code { flex: 1 1 280px; min-width: 0; font-size: 18px; font-weight: 600; overflow-wrap: anywhere; }
.ce-command button { min-width: 130px; }

.ce-footer { border-top: 1px solid #c5d1d3; }
.ce-footer .ce-nav { padding-block: 20px 28px; }
.ce-footer span { margin-right: auto; }

@media (max-width: 640px) {
  .ce-wide { display: none; }
  .ce-section { padding-top: 96px; }
}

@media (prefers-reduced-motion: reduce) {
  .ce-picture img { transition: none; }
}
</style>
