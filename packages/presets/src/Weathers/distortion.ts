import { Filter, UniformGroup } from "pixi.js";
import vertex from "../shaders/defaultFilter.vert.glsl?raw";
import { NOISE } from "./glsl";

/** How the image moves, in world pixels. */
export interface DistortionStyle {
  amount: [number, number];
  /** Size of the waves. */
  size: [number, number];
  /** World pixels in a second. Up is negative. */
  flow: [number, number];
  /** Change of the light in the waves. */
  shimmer: number;
}

export const DISTORTIONS: Record<string, DistortionStyle> = {
  // Hot air goes up in thin and fast waves
  heat: { amount: [2.3, 1.1], size: [52, 17], flow: [5, -58], shimmer: 0.09 },
  underwater: { amount: [2.6, 2.2], size: [90, 70], flow: [16, 12], shimmer: 0 },
};

const fragment = /* glsl */ `
  precision highp float;
  in vec2 vTextureCoord;
  out vec4 finalColor;
  uniform sampler2D uTexture;
  uniform highp vec4 uInputSize;
  uniform highp vec4 uInputClamp;
  uniform highp vec4 uOutputFrame;
  uniform float uTime;
  uniform float uStrength;
  uniform vec2  uAmount;
  uniform vec2  uSize;
  uniform vec2  uFlow;
  uniform float uShimmer;
  uniform vec3  uCamera; // place of the world on the screen, and its zoom
  ${NOISE}

  void main() {
    vec2 screen = uOutputFrame.xy + vTextureCoord * uInputSize.xy;
    vec2 world = (screen - uCamera.xy) / uCamera.z;
    vec2 p = (world - uFlow * uTime) / uSize;
    vec2 wave = vec2(noise(p), noise(p * 1.13 + 41.7)) * 0.65
      + vec2(noise(p * 2.3 + 11.0), noise(p * 2.1 + 73.0)) * 0.35 - 0.5;
    float place = 0.35 + 0.65 * smoothstep(0.3, 0.7, noise(world / 210.0 + uTime * 0.12));
    vec2 offset = wave * 2.0 * uAmount * uCamera.z * uStrength * place;
    vec4 color = texture(uTexture, clamp(vTextureCoord + offset * uInputSize.zw, uInputClamp.xy, uInputClamp.zw));
    color.rgb = min(color.rgb * (1.0 + wave.x * 2.0 * uShimmer * uStrength * place), vec3(color.a));
    finalColor = color;
  }
`;

/** Waves on what is already drawn. `target` is the container which has the filter. */
export function createDistortion(style: DistortionStyle) {
  const uniforms = new UniformGroup({
    uTime: { value: 0, type: "f32" },
    uStrength: { value: 0, type: "f32" },
    uAmount: { value: style.amount, type: "vec2<f32>" },
    uSize: { value: style.size, type: "vec2<f32>" },
    uFlow: { value: style.flow, type: "vec2<f32>" },
    uShimmer: { value: style.shimmer, type: "f32" },
    uCamera: { value: [0, 0, 1], type: "vec3<f32>" },
  });
  const filter = Filter.from({ gl: { vertex, fragment, name: "weather-distortion" }, resources: { distortion: uniforms } });
  let target: any;

  return {
    filter,
    attach(next: any) {
      if (!next || next === target) return;
      this.detach();
      target = next;
      target.filters = [...(target.filters ?? []), filter];
    },
    detach() {
      if (target && !target.destroyed) {
        const others = (target.filters ?? []).filter((other: unknown) => other !== filter);
        target.filters = others.length ? others : null;
      }
      target = undefined;
    },
    update(seconds: number, strength: number) {
      const values = uniforms.uniforms as any;
      values.uTime += seconds;
      values.uStrength = strength;
      const place = target?.worldTransform;
      if (place) values.uCamera = [place.tx, place.ty, Math.hypot(place.a, place.b) || 1];
    },
  };
}
