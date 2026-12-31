/** What the game and the home page both need to know of the village. */
export interface Point {
  x: number
  y: number
}

export type Direction = 'up' | 'down' | 'left' | 'right'

export const VILLAGE_READY = 'village:ready'
export const VILLAGE_FAILED = 'village:failed'

export const WIDTH = 740
export const HEIGHT = 493
export const HERO_START: Point = { x: 60, y: 312 }
export const CRYSTAL_START: Point = { x: 662, y: 312 }

/** Used by the keyboard, which cannot choose a point. */
export const SPOTS: Point[] = [{ x: 360, y: 440 }, { x: 176, y: 195 }, { x: 542, y: 195 }, { x: 662, y: 312 }]

const STREET = { top: 268, bottom: 326, middle: 312 }
/** Where the feet of the hero can be: the street, the road to the south, and both sides of the fountain. */
const GROUND = [
  { left: 30, right: 712, top: STREET.top, bottom: STREET.bottom },
  { left: 306, right: 416, top: 232, bottom: 480 },
  { left: 168, right: 184, top: 185, bottom: STREET.bottom },
  { left: 534, right: 550, top: 185, bottom: STREET.bottom },
]

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const isInStreet = ({ y }: Point) => y >= STREET.top && y <= STREET.bottom

/** The closest point where the hero can walk. */
export function closestGround(point: Point): Point {
  return GROUND
    .map((area) => ({ x: clamp(point.x, area.left, area.right), y: clamp(point.y, area.top, area.bottom) }))
    .sort((a, b) => distance(a, point) - distance(b, point))[0]
}

/** The corners of the way from one point to another: every way goes through the street. */
export function findRoute(from: Point, to: Point): Point[] {
  if (Math.abs(from.x - to.x) < 6) return [to]
  const streetY = isInStreet(from) ? from.y : STREET.middle
  return [{ x: from.x, y: streetY }, { x: to.x, y: streetY }, to]
    .filter((point, index, points) => distance(point, points[index - 1] ?? from) > 3)
}

export function directionTo(from: Point, to: Point): Direction {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left'
  return dy > 0 ? 'down' : 'up'
}

/** "297 px to the left and 102 px down" */
export function describeOffset(from: Point, to: Point): string {
  const dx = Math.round(to.x - from.x)
  const dy = Math.round(to.y - from.y)
  const parts: string[] = []
  if (Math.abs(dx) > 5) parts.push(`${Math.abs(dx)} px to the ${dx > 0 ? 'right' : 'left'}`)
  if (Math.abs(dy) > 5) parts.push(`${Math.abs(dy)} px ${dy > 0 ? 'down' : 'up'}`)
  return parts.join(' and ')
}
