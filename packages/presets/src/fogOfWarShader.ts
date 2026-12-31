import { BufferImageSource, GlProgram } from "pixi.js";
import { viewProgram } from "./Weathers/glsl";

let program: GlProgram | undefined;
let noise: BufferImageSource | undefined;

/** Random values which repeat. The clouds read them: it costs much less than computing them for each pixel. */
export const fogNoise = () => {
  if (noise && !noise.destroyed) return noise;
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  let state = 7;
  for (let i = 0; i < data.length; i++) {
    // mulberry32: a simpler generator makes stripes
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    data[i] = (value ^ (value >>> 14)) >>> 24;
  }
  return (noise = new BufferImageSource({
    resource: data,
    width: size,
    height: size,
    format: "rgba8unorm",
    alphaMode: "no-premultiply-alpha",
    addressMode: "repeat",
    scaleMode: "linear",
  }));
};

/**
 * Draws the fog from the grid: red is what is seen now, green is what was seen before.
 * The grid is read with a smooth curve, so its cells are never visible, even large ones.
 */
export const createFogOfWarShader = () =>
  (program ??= viewProgram(/* glsl */ `
  uniform sampler2D uGrid;
  uniform sampler2D uNoise;
  uniform vec2 uMapSize;
  uniform vec2 uGridCells;
  uniform float uCellSize;
  uniform float uTime;
  uniform float uSmooth;
  uniform float uClouds;
  uniform float uEdgeNoise;
  uniform float uEdgeWidth;
  uniform vec4 uUnknown;
  uniform vec4 uExplored;
  uniform vec3 uCloudColor;

  vec2 clouds2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = p - i;
    return texture(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 128.0).rg;
  }

  // Two patterns for the price of one
  vec2 fog2(vec2 p) {
    vec2 value = clouds2(p) * 0.53;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3;
    value += clouds2(p) * 0.29;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 5.7;
    return value + clouds2(p) * 0.18;
  }

  vec2 cellAt(vec2 world) {
    return texture(uGrid, world / uCellSize / uGridCells).rg;
  }

  // Cubic B-spline in four linear reads
  vec2 readGrid(vec2 world) {
    vec2 p = world / uCellSize - 0.5;
    vec2 i = floor(p);
    vec2 f = p - i;
    vec2 f2 = f * f;
    vec2 f3 = f2 * f;
    vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
    vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
    vec2 w3 = f3 / 6.0;
    vec2 g0 = w0 + w1;
    vec2 g1 = 1.0 - g0;
    vec2 a = (i - 0.5 + w1 / g0) / uGridCells;
    vec2 b = (i + 1.5 + w3 / g1) / uGridCells;
    return mix(
      mix(texture(uGrid, b).rg, texture(uGrid, vec2(a.x, b.y)).rg, g0.x),
      mix(texture(uGrid, vec2(b.x, a.y)).rg, texture(uGrid, a).rg, g0.x),
      g0.y
    );
  }

  void main(void) {
    vec2 world = vUV * uMapSize;

    if (uSmooth < 0.5) {
      vec2 cell = cellAt(world);
      vec4 flatFog = mix(uUnknown, uExplored, step(0.02, cell.g));
      float flatAlpha = flatFog.a * (1.0 - cell.r);
      finalColor = vec4(flatFog.rgb * flatAlpha, flatAlpha);
      return;
    }

    // Is there a border around here? The rest of the view does not pay for it
    float reach = uEdgeWidth * 0.75 * uEdgeNoise + uCellSize * 1.5;
    vec2 seen = cellAt(world);
    vec2 a = cellAt(world + vec2(reach, reach));
    vec2 b = cellAt(world + vec2(-reach, reach));
    vec2 c = cellAt(world + vec2(reach, -reach));
    vec2 d = cellAt(world - vec2(reach, reach));
    vec2 low = min(seen, min(min(a, b), min(c, d)));
    vec2 high = max(seen, max(max(a, b), max(c, d)));

    if (low.r > 0.998) {
      finalColor = vec4(0.0);
      return;
    }

    vec2 drift = vec2(uTime * 5.0, uTime * -3.0);
    if (max(high.r - low.r, high.g - low.g) > 0.003) {
      // The edge moves slowly, like the border of a cloud
      vec2 bend = fog2((world + drift) / 74.0) - 0.5;
      seen = readGrid(world + bend * uEdgeWidth * 1.5 * uEdgeNoise);
      float wisps = fog2((world + drift * 1.7) / 30.0).x - 0.5;
      vec2 border = 4.0 * seen * (1.0 - seen);
      seen = clamp(seen + wisps * border * 0.4 * uEdgeNoise, 0.0, 1.0);
    }
    float clear = smoothstep(0.0, 1.0, seen.r);
    float known = smoothstep(0.04, 0.6, seen.g);

    // Only the color changes in the clouds: an opaque fog never lets the map be seen
    float relief = 0.0;
    if (uClouds > 0.0) {
      vec2 q = world / 250.0;
      vec2 flow = fog2(q + vec2(uTime * 0.018, uTime * -0.013));
      float cloud = fog2(q * 1.6 + flow * 1.1 + vec2(uTime * 0.02, 0.0)).x;
      relief = smoothstep(0.28, 0.78, cloud) * 0.75 + smoothstep(0.45, 0.8, flow.x) * 0.25;
    }
    vec3 thick = mix(uUnknown.rgb, uCloudColor, relief * 0.58 * uClouds);
    vec3 thin = mix(uExplored.rgb, uCloudColor, relief * 0.22 * uClouds);

    vec4 fog = vec4(mix(thick, thin, known), mix(uUnknown.a, uExplored.a, known));
    float alpha = fog.a * (1.0 - clear);
    // Hides the steps of the dark gradients
    vec3 color = fog.rgb + (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
    finalColor = vec4(max(color, 0.0) * alpha, alpha);
  }
`));
