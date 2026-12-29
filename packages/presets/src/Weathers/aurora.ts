import { viewProgram } from "./glsl";

/** Curtains of light which wave at the top of the view. Draw it with an additive blend mode. */
export const createAuroraShader = () =>
  viewProgram(/* glsl */ `
  uniform float uTime;
  uniform vec2  uViewSize;
  uniform float uSpeed;
  uniform float uIntensity;
  uniform float uHeight;
  uniform vec3  uLowColor;
  uniform vec3  uHighColor;

  /** x: light, y: height above the lower edge of the curtain. */
  vec2 curtain(vec2 p, float seed, float time) {
    // The folds: the curtain is moved aside, so its rays get closer then further
    float fold = (noise(vec2(p.x * 1.3 + seed, time * 0.35)) - 0.5) * 0.7;
    float x = p.x + fold;
    float edge = 0.62 + (noise(vec2(x * 1.1 + seed * 3.1, time * 0.22)) - 0.5) * 0.5
      + (noise(vec2(x * 3.7 - seed, time * 0.4)) - 0.5) * 0.12;
    float up = edge - p.y;
    if (up < -0.03) return vec2(0.0);

    float rays = noise(vec2(x * 26.0 + seed, time * 0.9)) * 0.55 + noise(vec2(x * 61.0 - seed, time * 1.4)) * 0.25 + 0.3;
    float reach = 0.16 + 0.3 * noise(vec2(x * 2.3 + seed * 5.0, time * 0.3));
    float presence = smoothstep(0.28, 0.62, noise(vec2(p.x * 0.8 - seed * 2.0, time * 0.16)));
    float light = smoothstep(-0.03, 0.035, up) * exp(-max(up, 0.0) / reach) * rays * presence;
    return vec2(light, up / reach);
  }

  void main() {
    vec2 view = max(uViewSize, vec2(1.0));
    vec2 p = vec2(vUV.x * view.x / view.y, vUV.y / max(uHeight, 0.1));
    float time = uTime * max(uSpeed, 0.02);

    vec3 color = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      float layer = float(i);
      vec2 light = curtain(p + vec2(layer * 0.37, layer * 0.13), 7.0 + layer * 19.0, time * (1.0 - layer * 0.2));
      vec3 tint = mix(uLowColor, uHighColor, smoothstep(0.35, 1.9, light.y));
      color += tint * light.x * (1.0 - layer * 0.25);
    }
    // The sky around it takes its color
    float glow = exp(-p.y * 2.6) * 0.1;
    color += mix(uLowColor, uHighColor, 0.4) * glow;
    color *= uIntensity;
    color = 1.0 - exp(-color * 1.25);
    finalColor = vec4(color, max(max(color.r, color.g), color.b));
  }
`);
