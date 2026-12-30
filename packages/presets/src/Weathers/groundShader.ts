import { viewProgram } from "./glsl";

/** The water and the snow on the ground. The pattern is counted in world pixels. */
export const createGroundShader = () =>
  viewProgram(/* glsl */ `
  uniform vec2  uViewSize;
  uniform vec2  uViewportOrigin;
  uniform float uTime;
  uniform float uWetness;
  uniform float uSnow;
  uniform float uPuddles;
  uniform float uRain;      // Rings of the drops in the puddles
  uniform float uSnowOpacity;
  uniform vec3  uSkyColor;
  uniform float uHasMask;
  uniform vec4  uMaskArea;  // x, y, width, height in the world
  uniform sampler2D uMask;    // red: the ground, green: where the water can stay

  /** A ring in each cell, which grows then goes away. */
  float rings(vec2 p, float time) {
    vec2 cell = floor(p);
    vec2 seed = hash22(cell);
    float clock = time * (0.7 + seed.x * 0.5) + seed.y * 7.0;
    float life = fract(clock);
    vec2 center = 0.5 + (hash22(cell + floor(clock) * 1.7) - 0.5) * 0.44;
    float dist = length(fract(p) - center);
    float ring = 1.0 - smoothstep(0.0, 0.045, abs(dist - life * 0.27));
    return ring * (1.0 - life) * (1.0 - life);
  }

  void main() {
    vec2 world = vUV * uViewSize + uViewportOrigin;
    float ground = 1.0;
    float hollows = 1.0;
    if (uHasMask > 0.5) {
      vec2 place = (world - uMaskArea.xy) / uMaskArea.zw;
      vec4 mask = texture(uMask, clamp(place, 0.0, 1.0));
      vec2 inside = step(vec2(0.0), place) * step(place, vec2(1.0));
      hollows = smoothstep(0.35, 0.65, mask.g);
      ground = mask.r * inside.x * inside.y; // premultiplied: black and transparent are both outside
    }
    if (ground < 0.004) { finalColor = vec4(0.0); return; }

    float fine = noise(world / 13.0);
    vec4 color = vec4(0.0); // premultiplied

    if (uWetness > 0.001) {
      // The wet ground is darker, first by spots, as under the first drops
      float spread = smoothstep(1.0 - uWetness * 1.6, 1.35 - uWetness * 1.35, noise(world / 34.0) * 0.6 + fine * 0.4);
      float damp = uWetness * 0.4 * mix(spread, 1.0, uWetness);
      color = vec4(vec3(0.05, 0.08, 0.15) * damp, damp);

      float filled = smoothstep(0.3, 1.0, uWetness) * clamp(uPuddles, 0.0, 2.0);
      if (filled > 0.001) {
        // Flattened by the point of view
        float hollow = fbm(world / vec2(170.0, 105.0) + 3.7) * 0.93 + fine * 0.07;
        float level = mix(0.86, 0.6, min(filled, 1.0)) - max(filled - 1.0, 0.0) * 0.12;
        float puddle = smoothstep(level, level + 0.022, hollow);
        float shore = puddle * (1.0 - smoothstep(level + 0.02, level + 0.06, hollow));

        vec2 wave = vec2(noise(world / 26.0 + uTime * 0.5), noise(world / 26.0 - uTime * 0.43 + 9.0)) - 0.5;
        float cloud = noise(world / vec2(150.0, 90.0) + wave * 0.35 + uTime * 0.04);
        vec3 water = mix(uSkyColor * 0.3, uSkyColor * 0.72, smoothstep(0.38, 0.72, cloud));
        water = mix(water, uSkyColor * 0.13, shore * 0.8);
        float shine = smoothstep(0.7, 0.86, noise(world / vec2(46.0, 11.0) + wave * 0.9));
        water += shine * 0.22;

        vec2 flat_ = world / vec2(1.0, 0.6);
        float drops = rings(flat_ / 30.0, uTime) + rings(flat_ / 21.0 + 5.3, uTime * 1.2 + 3.0) * 0.7;
        water += drops * uRain * 0.6;
        float cover = puddle * hollows * 0.72;
        color = color * (1.0 - cover) + vec4(min(water, vec3(1.0)) * cover, cover);
      }
    }

    if (uSnow > 0.001) {
      vec2 p = world / 74.0;
      float drift = fbm(p);
      float height = drift * 0.72 + fine * 0.28;
      float level = mix(0.86, 0.02, pow(uSnow, 0.75));
      float cover = smoothstep(level, level + 0.085, height);
      // Lit from the top left: the slopes to the other side are blue
      float slope = clamp((drift - fbm(p + vec2(0.1, 0.12))) * 2.6 + (fine - 0.5) * 0.22, -1.0, 1.0);
      vec3 powder = mix(vec3(0.75, 0.83, 0.95), vec3(0.98, 0.99, 1.0), 0.68 + slope * 0.6);
      float edge = 1.0 - smoothstep(level + 0.04, level + 0.17, height);
      powder = mix(powder, vec3(0.62, 0.72, 0.87), edge * 0.5);
      vec2 grain = floor(world / 2.0);
      float spark = step(0.9965, hash12(grain)) * (0.5 + 0.5 * sin(uTime * 2.2 + hash12(grain + 7.0) * 6.28));
      powder = min(powder + spark * 0.4, vec3(1.0));
      float body = cover * uSnowOpacity;
      color = color * (1.0 - body) + vec4(powder * body, body);
    }

    finalColor = color * ground;
  }
`);
