import { viewProgram } from "./glsl";
import { WEATHER_WORLD_UNIT } from "./world";

/** The color of the water, and the light of the surface which plays on the ground. */
export const createUnderwaterShader = () =>
  viewProgram(/* glsl */ `
  uniform float uTime;
  uniform vec2  uViewSize;
  uniform vec2  uViewportOrigin;
  uniform float uSpeed;
  uniform float uCaustics;
  uniform float uHaze;
  uniform vec3  uWaterColor;

  /** Distance between the two closest points of a moving mesh: 0 on the threads of light. */
  float threads(vec2 p, float time) {
    vec2 cell = floor(p);
    vec2 local = fract(p);
    float first = 8.0;
    float second = 8.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 offset = vec2(float(x), float(y));
        vec2 seed = hash22(cell + offset);
        vec2 point = offset + 0.5 + 0.42 * sin(time * (0.7 + seed.yx * 0.6) + seed * 6.2831) - local;
        float dist = dot(point, point);
        if (dist < first) { second = first; first = dist; }
        else if (dist < second) second = dist;
      }
    }
    return sqrt(second) - sqrt(first);
  }

  void main() {
    vec2 world = (vUV * max(uViewSize, vec2(1.0)) + uViewportOrigin) / ${WEATHER_WORLD_UNIT}.0;
    float time = uTime * max(uSpeed, 0.02) * 1.6;
    vec2 warp = vec2(noise(world * 5.0 + time * 0.3), noise(world * 5.0 - time * 0.25 + 9.0)) - 0.5;

    float wide = 1.0 - smoothstep(0.0, 0.2, threads(world * 9.0 + warp * 1.4, time));
    float fine = 1.0 - smoothstep(0.0, 0.24, threads(world * 15.0 - warp * 1.7 + 4.0, time * 1.25));
    // The two nets together: bright where they meet
    float light = wide * wide * 0.5 + fine * fine * 0.22 + wide * fine * 0.75;
    light *= 0.35 + 0.9 * smoothstep(0.25, 0.75, noise(world * 1.7 + time * 0.08));

    float depth = 0.75 + 0.5 * noise(world * 2.1 - time * 0.05);
    float tint = clamp(uHaze * 0.4 * depth, 0.0, 0.92);
    vec3 glow = vec3(0.72, 0.97, 1.0) * light * uCaustics * 0.3;
    // The light is added over the tint: it has no alpha of its own
    finalColor = vec4(uWaterColor * tint + glow, tint);
  }
`);
