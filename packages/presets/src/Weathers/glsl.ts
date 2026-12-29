import { GlProgram } from "pixi.js";

const VERTEX = /* glsl */ `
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

/** Hashes without sine, so all the GPUs draw the same pattern. */
export const NOISE = /* glsl */ `
  float hash12(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  vec2 hash22(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
      mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float value = noise(p) * 0.53;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3;
    value += noise(p) * 0.29;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 5.7;
    return value + noise(p) * 0.18;
  }
`;

/** A program for a mesh which covers the view. `vUV` goes from 0 to 1. */
export const viewProgram = (body: string) =>
  new GlProgram({
    vertex: VERTEX,
    fragment: `
  precision highp float;
  in vec2 vUV;
  out vec4 finalColor;
  ${NOISE}
  ${body}`,
  });
