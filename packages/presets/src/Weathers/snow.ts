import { GlProgram } from "pixi.js";
import { WEATHER_WORLD_UNIT } from "./world";

/**
 * Creates a performant snow shader program.
 * Optimized with early exits and a capped loop count.
 */
export function createSnowShader(): GlProgram {
  const vertexSrc = /* glsl */ `
    precision mediump float;
    in vec2 aPosition;
    in vec2 aUV;
    out vec2 vUV;
    uniform mat3 uProjectionMatrix;
    uniform mat3 uWorldTransformMatrix;
    uniform mat3 uTransformMatrix;
    void main(void) {
      vUV = aUV;
      mat3 modelViewProjectionMatrix = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
      gl_Position = vec4((modelViewProjectionMatrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
    }
  `;

  const fragmentSrc = /* glsl */ `
    precision highp float;
    in vec2 vUV;
    out vec4 finalColor;

    uniform float uTime;
    uniform vec2  uViewSize;
    uniform vec2  uViewportOrigin;
    // The way made by the wind and by the fall, not their force: the flakes do not jump when it changes
    uniform vec2  uTravel;
    uniform float uWindForce;
    uniform float uSnowSpeed;
    uniform float uSnowDensity;
    uniform float uMaxFlakes;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    /**
     * One flake at most in each cell. It stays inside of its cell, so it is never cut.
     * Returns its light, and the shade around it which makes it visible on a clear ground.
     */
    vec2 snowLayer(vec2 uv, float depth, float scale, float size, float softness, float density, vec2 dir, float stretch, float angle) {
      // Each layer has its own grid, turned in another way: its cells do not make lines
      mat2 turn = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
      vec2 p = turn * (uv - uTravel * depth) * scale;
      dir = turn * dir;
      p.y += hash(vec2(floor(p.x), scale)) * 17.0;
      vec2 cell = floor(p);
      float rnd = hash(cell + scale);
      if (rnd > density) return vec2(0.0);

      vec2 seed = vec2(hash(cell + 3.7), hash(cell + 22.9));
      float room = 1.0 / (1.0 + stretch);
      vec2 center = 0.5 + (seed - 0.5) * 0.56 * room;
      center.x += sin(uTime * (0.5 + seed.x * 0.7) + seed.y * 6.283) * 0.1 * room;
      center.y += cos(uTime * (0.3 + seed.y * 0.5) + seed.x * 6.283) * 0.05 * room;

      vec2 delta = fract(p) - center;
      float along = dot(delta, dir);
      float across = dot(delta, vec2(-dir.y, dir.x));
      float ratio = sqrt(1.0 + stretch);
      float dist = length(vec2(along / ratio, across * ratio));

      float radius = size * mix(0.55, 1.0, hash(cell + 41.3));
      float light = 1.0 - smoothstep(radius * (1.0 - softness), radius, dist);
      float shade = 1.0 - smoothstep(radius * 0.7, radius * 1.45, dist);
      return vec2(light, shade);
    }

    void main() {
      // Counted in world pixels: the flakes keep their size and place when the camera moves or zooms.
      vec2 uv = (vUV * max(uViewSize, vec2(1.0)) + uViewportOrigin) / ${WEATHER_WORLD_UNIT}.0;

      float density = clamp(uSnowDensity / 330.0, 0.08, 0.72) * clamp(uMaxFlakes / 130.0, 0.4, 1.1);
      float fall = uSnowSpeed * 0.9 + 0.15;
      vec2 velocity = vec2(uWindForce, fall);
      vec2 dir = normalize(velocity + vec2(0.0, 0.0001));
      // Fast flakes leave a trail
      float stretch = clamp((length(velocity) - 0.75) * 2.2, 0.0, 2.2);

      // From the farthest flakes, small and many, to a few ones close to the eye, large and blurred
      vec2 far = snowLayer(uv, 0.45, 46.0, 0.12, 0.5, density, dir, stretch * 0.5, 0.6);
      vec2 middle = snowLayer(uv, 0.7, 29.0, 0.14, 0.45, density * 0.9, dir, stretch * 0.8, -0.95);
      vec2 near = snowLayer(uv, 1.0, 16.0, 0.135, 0.5, density * 0.75, dir, stretch, 0.35);
      vec2 close = snowLayer(uv, 1.7, 6.5, 0.14, 0.95, density * 0.3, dir, stretch, -0.5);

      float light = max(max(far.x * 0.7, middle.x * 0.88), max(near.x, close.x * 0.5));
      float shade = max(max(far.y * 0.6, middle.y * 0.85), max(near.y, close.y * 0.25)) * 0.34;

      // Blown snow of the blizzards
      float storm = smoothstep(0.3, 0.9, abs(uWindForce));
      if (storm > 0.0) {
        vec2 q = uv - uTravel * 1.25;
        q = vec2(dot(q, dir), dot(q, vec2(-dir.y, dir.x)));
        float gust = noise(q * vec2(2.2, 6.0)) * 0.65 + noise(q * vec2(5.0, 15.0) + 7.3) * 0.35;
        light = max(light, storm * mix(0.12, 0.42, smoothstep(0.25, 0.85, gust)));
      }

      float alpha = light + shade * (1.0 - light);
      vec3 color = vec3(0.96, 0.98, 1.0) * light + vec3(0.2, 0.3, 0.47) * shade * (1.0 - light);
      finalColor = vec4(color, alpha);
    }
  `;

  return new GlProgram({ vertex: vertexSrc, fragment: fragmentSrc });
}
