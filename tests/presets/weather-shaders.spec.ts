import { GlobalUniformSystem } from "pixi.js";
import { describe, expect, test } from "vitest";
import { createCloudShader, createFogShader } from "../../packages/presets/src/Weathers/fog";
import { createRaysShader } from "../../packages/presets/src/Weathers/rays";
import { createSnowShader } from "../../packages/presets/src/Weathers/snow";
import { createAuroraShader } from "../../packages/presets/src/Weathers/aurora";
import { createUnderwaterShader } from "../../packages/presets/src/Weathers/underwater";
import { createFogOfWarShader } from "../../packages/presets/src/fogOfWarShader";
import { createGroundShader } from "../../packages/presets/src/Weathers/groundShader";

/** The uniforms PixiJS gives to every shader: one declared with the same name is replaced by it. */
const globalUniforms = () => {
  const system = new GlobalUniformSystem({ renderPipes: {} } as any) as any;
  return Object.keys(system._createUniforms().uniforms);
};
const declared = (source: string) =>
  [...source.matchAll(/uniform\s+(?:(?:low|medium|high)p\s+)?\w+\s+(\w+)/g)].map((match) => match[1]);

describe("Weather shaders", () => {
  test.each([
    ["fog", createFogShader],
    ["cloud", createCloudShader],
    ["rays", createRaysShader],
    ["snow", createSnowShader],
    ["aurora", createAuroraShader],
    ["underwater", createUnderwaterShader],
    ["ground", createGroundShader],
  ])("%s has no uniform that PixiJS replaces", (_name, create) => {
    const globals = globalUniforms();
    expect(globals).toContain("uResolution");
    const uniforms = declared(create().fragment!);
    expect(uniforms).toContain("uViewSize");
    expect(uniforms.filter((name) => globals.includes(name))).toEqual([]);
  });

  test("neither has the fog of war", () => {
    const globals = globalUniforms();
    const uniforms = declared(createFogOfWarShader().fragment!);
    expect(uniforms).toContain("uGrid");
    expect(uniforms.filter((name) => globals.includes(name))).toEqual([]);
  });
});
