<template>
  <div class="demo">
    <div class="demo-stage">
      <div ref="world" class="demo-world">
        <img class="demo-poster" src="/demo/poster.webp" alt="A village square with a fountain, a knight, a villager, a merchant and a cat" />
        <iframe
          v-if="mounted && !failed"
          ref="frame"
          class="demo-game"
          :class="{ 'is-ready': ready }"
          :src="withBase('/demo/village.html')"
          :style="{ width: `${WIDTH}px`, height: `${HEIGHT}px`, scale }"
          title="The game played by the agent"
          tabindex="-1"
        ></iframe>

        <svg v-if="route.length" class="demo-route" :viewBox="`0 0 ${WIDTH} ${HEIGHT}`" aria-hidden="true">
          <polyline :points="routePoints" stroke="#1b272d" stroke-width="6" />
          <polyline :points="routePoints" stroke="#fff" stroke-width="3" stroke-dasharray="9 6" />
        </svg>
        <div v-for="mark in marks" :key="mark.label" class="demo-mark" :class="{ 'is-bug': mark.bug }" :style="mark.style">
          <span>{{ mark.label }}</span>
        </div>

        <button v-if="ready" type="button" class="demo-place" aria-label="Move the crystal" @click="place"></button>
      </div>

      <div v-if="!failed" class="demo-status">
        <span :class="['demo-clock', { 'is-paused': phase === 'thinking' }]">{{ statusLabel }}</span>
        <span class="demo-score">Score {{ score }}</span>
      </div>
      <div v-if="!failed" class="demo-keys" aria-hidden="true">
        <span v-for="key in KEYS" :key="key" :class="[`is-${key}`, { 'is-pressed': pressed === key }]">
          <svg viewBox="0 0 24 24"><path d="M4 12h16M13 5l7 7-7 7" /></svg>
        </span>
      </div>
    </div>

    <div class="demo-panel">
      <div class="demo-head">
        <p class="demo-request">{{ request }}</p>
        <button v-if="ready" type="button" class="demo-replay" @click="busy ? stop() : playStory()">
          {{ busy ? 'Stop' : played ? 'Replay' : 'Play' }}
        </button>
      </div>
      <div ref="logBox" class="demo-log" role="log" aria-label="What the agent does" tabindex="0">
        <div v-for="(line, index) in log" :key="index" class="demo-line">
          <strong :class="`is-${line.verb.toLowerCase()}`">{{ line.verb }}</strong>
          <div>
            {{ line.text }}
            <pre v-if="line.code">{{ line.code }}</pre>
          </div>
        </div>
      </div>
    </div>
  </div>
  <p v-if="!failed" class="demo-hint">Your turn: pick a spot on the street for the crystal. The agent will go and get it.</p>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { withBase } from 'vitepress'
import type { Driver } from '@canvasengine/agent'
import {
  CRYSTAL_START, HEIGHT, HERO_START, SPOTS, VILLAGE_FAILED, VILLAGE_READY, WIDTH,
  closestGround, describeOffset, directionTo, findRoute, type Direction, type Point,
} from './village'

interface Line {
  verb: 'Writes' | 'Looks' | 'Plays' | 'Notices' | 'Fixes' | 'Replays' | 'Checks'
  text: string
  code?: string
}

const KEYS: Direction[] = ['up', 'left', 'down', 'right']
const REQUEST = 'Add a crystal that the hero can pick up.'
const WRITES: Line = { verb: 'Writes', text: 'I add the crystal to the scene.', code: '<Sprite id="crystal" image="crystal.png" />' }
const FIXES: Line = { verb: 'Fixes', text: 'The hero moves 4 px at a time, so it steps over the crystal.', code: '- if (distance < 1)\n+ if (distance < 40)' }
/** Shown without animation: when the game cannot start, or when the visitor prefers less motion. */
const SUMMARY: Line[] = [
  WRITES,
  { verb: 'Plays', text: 'I walk to the crystal with the arrow keys.' },
  { verb: 'Notices', text: 'The hero is on the crystal, but the score is still 0. That is a bug.' },
  FIXES,
  { verb: 'Checks', text: 'The score goes from 0 to 1. It works.' },
]

const frame = ref<HTMLIFrameElement>()
const logBox = ref<HTMLElement>()
const world = ref<HTMLElement>()
/** The game has one size, and grows with the page. */
const scale = ref(1)
let resizeObserver: ResizeObserver
const mounted = ref(false)
const ready = ref(false)
const failed = ref(false)
const busy = ref(false)
const played = ref(false)
const phase = ref<'thinking' | 'playing' | 'idle'>('idle')
const pressed = ref<Direction | null>(null)
const score = ref(0)
const request = ref(REQUEST)
const log = ref<Line[]>([])
const route = shallowRef<Point[]>([])
const marks = shallowRef<{ label: string; bug?: boolean; style: Record<string, string> }[]>([])

const routePoints = computed(() => route.value.map(({ x, y }) => `${x},${y - 6}`).join(' '))
const statusLabel = computed(() => {
  if (phase.value === 'thinking') return 'Game paused'
  if (phase.value === 'playing') return 'Agent playing'
  return score.value ? 'It works' : 'Ready'
})

/** Thrown by a run that another one has replaced. */
const REPLACED = Symbol('replaced')
let driver: Driver
let current = 0
let timer = 0
let nextSpot = 0
/** The driver plays one action at a time. */
let lastAction: Promise<unknown> = Promise.resolve()

/** Runs a scenario, and gives up quietly as soon as another one starts. */
async function start(scenario: (run: ReturnType<typeof createRun>) => Promise<void>) {
  const run = createRun(++current)
  clearScene()
  busy.value = true
  await lastAction.catch(() => {})
  try {
    await run.act(() => releaseKeys())
    await scenario(run)
    phase.value = 'idle'
    busy.value = false
    played.value = true
  } catch (error) {
    if (error !== REPLACED) throw error
  }
}

function createRun(id: number) {
  const check = () => {
    if (id !== current) throw REPLACED
  }
  const act = async <T>(action: () => Promise<T>): Promise<T> => {
    check()
    const result = action()
    lastAction = result
    const value = await result
    check()
    return value
  }
  const wait = async (ms: number) => {
    check()
    await new Promise((resolve) => setTimeout(resolve, ms))
    check()
  }
  const say = (line: Line) => {
    check()
    log.value = [...log.value, line]
    nextTick(() => logBox.value?.scrollTo({ top: logBox.value.scrollHeight }))
  }

  /** Plays the game in real time while a key is held, until the hero is at the point. */
  const walkTo = async (to: Point, speed: number) => {
    const from = heroPosition()
    const key = directionTo(from, to)
    const axis = key === 'left' || key === 'right' ? 'x' : 'y'
    const total = Math.abs(to[axis] - from[axis])
    pressed.value = key
    await act(() => driver.keyDown(key))
    let last = performance.now()
    let rest = 0
    // Four pixels per frame: a hero that is less than half a step away is there
    while (total - Math.abs(heroPosition()[axis] - from[axis]) > 2) {
      const now = await nextFrame()
      check()
      rest += Math.min(now - last, 100) * 0.06 * speed
      last = now
      const frames = Math.min(Math.floor(rest), Math.ceil((total - Math.abs(heroPosition()[axis] - from[axis])) / 4))
      if (frames < 1) continue
      rest -= frames
      await act(() => driver.step(frames))
      score.value = driver.getState().score
    }
    pressed.value = null
    await act(() => driver.keyUp(key))
  }

  const walk = async (points: Point[], speed = 1) => {
    phase.value = 'playing'
    marks.value = []
    route.value = []
    for (const point of points) await walkTo(point, speed)
    await act(() => driver.step(2))
    score.value = driver.getState().score
  }

  /** Shows what the agent reads in the scene. */
  const look = (points: Point[]) => {
    check()
    phase.value = 'thinking'
    marks.value = [markOf('#hero', 'Hero'), markOf('#crystal', 'Crystal')]
    route.value = [heroPosition(), ...points.slice(0, -1), stopBefore(points.at(-2) ?? heroPosition(), points.at(-1)!)]
  }

  return { act, wait, say, walk, look }
}

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))

function heroPosition(): Point {
  const { heroX, heroY } = driver.getState()
  return { x: heroX, y: heroY }
}

function markOf(selector: string, label: string, bug = false) {
  const { box } = driver.get(selector)
  return {
    label,
    bug,
    style: {
      left: `${((box.x - 6) / WIDTH) * 100}%`,
      top: `${((box.y - 6) / HEIGHT) * 100}%`,
      width: `${((box.width + 12) / WIDTH) * 100}%`,
      height: `${((box.height + 12) / HEIGHT) * 100}%`,
    },
  }
}

/** Ends the drawn route at the edge of the crystal, not over it. */
function stopBefore(from: Point, crystal: Point): Point {
  const gap = { left: { x: 24, y: 0 }, right: { x: -24, y: 0 }, up: { x: 0, y: 12 }, down: { x: 0, y: -80 } }[directionTo(from, crystal)]
  const reach = (start: number, end: number, offset: number) => (Math.abs(end - start) > Math.abs(offset) ? end + offset : start)
  return { x: reach(from.x, crystal.x, gap.x), y: reach(from.y, crystal.y, gap.y) }
}

async function releaseKeys() {
  for (const key of KEYS) await driver.keyUp(key)
}

function clearScene() {
  pressed.value = null
  marks.value = []
  route.value = []
}

function playStory() {
  return start(async ({ act, wait, say, walk, look }) => {
    request.value = REQUEST
    log.value = []
    phase.value = 'thinking'
    const placeHero = { heroX: HERO_START.x, heroY: HERO_START.y }
    await act(() => driver.setState({
      ...placeHero, crystalX: CRYSTAL_START.x, crystalY: CRYSTAL_START.y, crystalVisible: false, pickupDistance: 1, score: 0,
    }))
    score.value = 0
    await wait(1000)

    await act(() => driver.setState({ crystalVisible: true }))
    say(WRITES)
    await wait(2400)

    look([CRYSTAL_START])
    say({ verb: 'Looks', text: `The crystal is ${describeOffset(heroPosition(), CRYSTAL_START)} of the hero.` })
    await wait(2600)

    say({ verb: 'Plays', text: 'I hold the right arrow key.' })
    await walk([CRYSTAL_START])
    phase.value = 'thinking'
    marks.value = [markOf('#hero', `Still ${score.value}`, true)]
    await wait(400)
    say({ verb: 'Notices', text: `The hero is on the crystal, but the score is still ${score.value}. That is a bug.` })
    await wait(3200)

    marks.value = []
    say(FIXES)
    await wait(3400)

    say({ verb: 'Replays', text: 'I start again from the same place.' })
    await act(() => driver.setState({ ...placeHero, pickupDistance: 40 }))
    await wait(900)
    await walk([CRYSTAL_START], 1.6)
    say({ verb: 'Checks', text: `The score goes from 0 to ${score.value}. It works.` })
  })
}

function fetchCrystal(crystal: Point) {
  return start(async ({ act, wait, say, walk, look }) => {
    request.value = 'I moved the crystal. Does it still work?'
    log.value = []
    await act(() => driver.setState({ crystalX: crystal.x, crystalY: crystal.y, crystalVisible: true, pickupDistance: 40 }))
    const before = score.value = driver.getState().score
    if (!driver.getState().crystalVisible) {
      say({ verb: 'Checks', text: `The hero was already there. The score is ${before}.` })
      return
    }

    const from = heroPosition()
    const points = findRoute(from, crystal)
    look(points)
    say({ verb: 'Looks', text: `The crystal is now ${describeOffset(from, crystal)}.` })
    await wait(1700)

    const keys = points.map((point, index) => directionTo(points[index - 1] ?? from, point))
    say({ verb: 'Plays', text: `I press the arrow keys: ${keys.join(', then ')}.` })
    await walk(points, 1.3)
    say({ verb: 'Checks', text: `The crystal is picked up. The score goes from ${before} to ${score.value}.` })
  })
}

async function stop() {
  current++
  clearScene()
  busy.value = false
  played.value = true
  phase.value = 'idle'
  await lastAction.catch(() => {})
  await releaseKeys()
}

function place(event: MouseEvent) {
  // The keyboard also clicks, but without a position
  if (!event.detail) return fetchCrystal(SPOTS[nextSpot++ % SPOTS.length])
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  return fetchCrystal(closestGround({
    x: ((event.clientX - box.left) / box.width) * WIDTH,
    // The pointer shows the middle of the crystal, the game wants its foot
    y: ((event.clientY - box.top) / box.height) * HEIGHT + 20,
  }))
}

function onMessage(event: MessageEvent) {
  if (event.origin !== location.origin || event.source !== frame.value?.contentWindow) return
  if (event.data === VILLAGE_FAILED) return giveUp()
  if (event.data !== VILLAGE_READY || ready.value) return
  clearTimeout(timer)
  driver = (frame.value!.contentWindow as any).villageDriver
  ready.value = true
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) log.value = SUMMARY
  else playStory()
}

function giveUp() {
  clearTimeout(timer)
  failed.value = true
  log.value = SUMMARY
}

onMounted(() => {
  window.addEventListener('message', onMessage)
  timer = window.setTimeout(giveUp, 20_000)
  resizeObserver = new ResizeObserver(([entry]) => { scale.value = entry.contentRect.width / WIDTH })
  resizeObserver.observe(world.value!)
  mounted.value = true
})

onBeforeUnmount(() => {
  current++
  clearTimeout(timer)
  resizeObserver?.disconnect()
  window.removeEventListener('message', onMessage)
})
</script>

<style scoped>
.demo {
  display: flex;
  flex-wrap: wrap;
  margin-top: 44px;
  overflow: hidden;
  background: var(--ink);
  border-radius: 56px 10px 56px 10px;
}

.demo-stage {
  position: relative;
  flex: 999 1 560px;
  min-width: 0;
  aspect-ratio: 740 / 493;
  container-type: size;
  overflow: hidden;
  background: #33434b;
}

/* Covers the stage and keeps its shape, so the marks stay on the characters */
.demo-world {
  position: absolute;
  top: 50%;
  left: 50%;
  width: max(100cqw, 150.1cqh);
  aspect-ratio: 740 / 493;
  transform: translate(-50%, -50%);
}

.demo-poster,
.demo-route,
.demo-place {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
}

.demo-game { position: absolute; top: 0; left: 0; border: 0; opacity: 0; transform-origin: 0 0; }
.demo-game.is-ready { opacity: 1; }
.demo-route { fill: none; stroke-linejoin: round; }
.demo-place { padding: 0; background: transparent; cursor: crosshair; }
.demo-place:focus-visible { outline-offset: -6px; }

.demo-mark {
  --mark: #7ed694;
  position: absolute;
  border: 3px solid var(--mark);
  border-radius: 8px 2px 8px 2px;
  box-shadow: 0 0 0 2px var(--ink);
}

.demo-mark.is-bug { --mark: #ff9dab; }

.demo-mark span {
  position: absolute;
  bottom: calc(100% + 4px);
  left: 50%;
  padding: 0 7px;
  font-size: clamp(12px, 2cqw, 15px);
  font-weight: 700;
  line-height: 1.5;
  white-space: nowrap;
  color: var(--ink);
  background: var(--mark);
  border-radius: 6px 2px 6px 2px;
  transform: translateX(-50%);
}

.demo-status {
  position: absolute;
  top: 18px;
  right: 20px;
  left: 24px;
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 17px;
  font-weight: 700;
  line-height: 1.3;
  white-space: nowrap;
  pointer-events: none;
}

.demo-status span { padding: 7px 14px; border-radius: 14px 4px 14px 4px; }
.demo-clock { color: var(--ink); background: var(--green); }
.demo-clock.is-paused { background: #fff; }
.demo-status .demo-score { color: #fff; font-variant-numeric: tabular-nums; background: var(--ink); border-radius: 4px 14px 4px 14px; }

.demo-keys {
  position: absolute;
  bottom: 18px;
  left: 20px;
  display: grid;
  grid-template-areas: '. up .' 'left down right';
  grid-template-columns: repeat(3, clamp(26px, 5.4cqw, 44px));
  gap: 4px;
  pointer-events: none;
}

.demo-keys span {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  color: var(--mist);
  background: var(--ink);
  border-radius: 9px 3px 9px 3px;
}

.demo-keys .is-pressed { color: var(--ink); background: var(--orange); transform: translateY(3px); }
.demo-keys svg { width: 50%; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.demo-keys .is-up { grid-area: up; }
.demo-keys .is-left { grid-area: left; }
.demo-keys .is-down { grid-area: down; }
.demo-keys .is-right { grid-area: right; }
.demo-keys .is-up svg { rotate: -90deg; }
.demo-keys .is-left svg { rotate: 180deg; }
.demo-keys .is-down svg { rotate: 90deg; }

.demo-panel {
  display: flex;
  flex: 1 1 360px;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  padding: 24px 26px 26px;
  color: var(--mist);
}

.demo-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }

.demo-request {
  padding: 10px 16px;
  font-size: 17px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ink);
  background: var(--mist);
  border-radius: 18px 18px 18px 4px;
}

.demo-replay {
  flex: none;
  min-height: 44px;
  padding: 0 14px;
  font-size: 16px;
  font-weight: 600;
  color: var(--mist);
  border: 1px solid #72868f;
  border-radius: 14px 4px 14px 4px;
}

.demo-log {
  display: flex;
  flex: 1 1 300px;
  flex-direction: column;
  gap: 14px;
  height: 300px;
  overflow-y: auto;
  font-size: 17px;
  line-height: 1.4;
}

.demo-line { display: flex; gap: 14px; }
.demo-line strong { flex: 0 0 62px; }
.demo-line > div { flex: 1; min-width: 0; }
.is-writes, .is-fixes { color: #7fd3e8; }
.is-looks, .is-checks { color: #7ed694; }
.is-plays, .is-replays { color: #ffb273; }
.is-notices { color: #ff9dab; }

.demo-line pre {
  padding: 9px 12px;
  margin-top: 8px;
  font-size: 13.5px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  background: var(--slate);
  border-radius: 12px 4px 12px 4px;
}

.demo-hint { margin-top: 18px; font-weight: 600; }

@media (max-width: 640px) {
  .demo-status { top: 10px; right: 12px; left: 22px; font-size: 14px; }
  .demo-status span { padding: 4px 10px; }
  .demo-keys { bottom: 10px; left: 12px; }
}
</style>
