export interface RopePoint {
  x: number;
  y: number;
}

const distance = (a: RopePoint, b: RopePoint) => Math.hypot(b.x - a.x, b.y - a.y);

/** Points of a curve between two ends, which goes down by `sag` in its middle. */
const curve = (from: RopePoint, to: RopePoint, sag: number, segments: number): RopePoint[] => {
  const points: RopePoint[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    points.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t + 4 * sag * t * (1 - t) });
  }
  return points;
};

export const ropeLength = (points: RopePoint[]) => {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += distance(points[i - 1], points[i]);
  return length;
};

/** A rope between two ends, longer than their distance by `slack` pixels: it hangs. */
export function hangingRope(from: RopePoint, to: RopePoint, slack = 0, segments = 24): RopePoint[] {
  const steps = Math.max(1, Math.round(segments));
  if (!(slack > 0)) return curve(from, to, 0, steps);
  const length = distance(from, to) + slack;
  // The curve gets longer with its sag, which cannot be more than its length
  let low = 0;
  let high = length;
  for (let i = 0; i < 24; i++) {
    const sag = (low + high) / 2;
    if (ropeLength(curve(from, to, sag, steps)) < length) low = sag;
    else high = sag;
  }
  return curve(from, to, (low + high) / 2, steps);
}

export interface RopeMesh {
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

/**
 * A band of triangles along the points.
 *
 * @param tile - Length of one image along the rope. 0 stretches one image over the whole rope.
 */
export function ropeMesh(points: RopePoint[], thickness: number, tile = 0): RopeMesh {
  const total = points.length < 2 ? 0 : points.length;
  const positions = new Float32Array(total * 4);
  const uvs = new Float32Array(total * 4);
  const indices = new Uint32Array(Math.max(0, total - 1) * 6);
  const length = ropeLength(points);
  let done = 0;
  // Two points at the same place have no direction: the last one is kept
  let before = { x: 1, y: 0 };
  const direction = (i: number) => {
    for (let j = i; j < total - 1; j++) {
      const size = distance(points[j], points[j + 1]);
      if (size > 1e-6) return { x: (points[j + 1].x - points[j].x) / size, y: (points[j + 1].y - points[j].y) / size };
    }
    return before;
  };
  if (total) before = direction(0);

  for (let i = 0; i < total; i++) {
    const after = i < total - 1 ? direction(i) : before;
    // At a corner, the side is between the two directions, and longer to keep the thickness
    let sideX = before.y + after.y;
    let sideY = -(before.x + after.x);
    const size = Math.hypot(sideX, sideY);
    if (size < 1e-6) {
      sideX = after.y;
      sideY = -after.x;
    } else {
      sideX /= size;
      sideY /= size;
    }
    const half = thickness / 2 / Math.max(0.5, sideX * after.y - sideY * after.x);
    if (i > 0) done += distance(points[i - 1], points[i]);
    const u = tile > 0 ? done / tile : length > 0 ? done / length : 0;
    const { x, y } = points[i];
    positions.set([x + sideX * half, y + sideY * half, x - sideX * half, y - sideY * half], i * 4);
    uvs.set([u, 0, u, 1], i * 4);
    if (i < total - 1) indices.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3], i * 6);
    before = after;
  }
  return { positions, uvs, indices };
}
