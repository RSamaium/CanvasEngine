import { describe, expect, test } from "vitest";
import canvasengine, {
  canvasengineManualChunks,
  createRuntimeChunks,
  importedNames,
  withCanvasEngineManualChunks,
} from "../index";

describe("CanvasEngine Vite production chunks", () => {
  test("groups Pixi modules in a stable Pixi chunk", () => {
    expect(
      canvasengineManualChunks(
        "/project/node_modules/.pnpm/pixi.js@8.18.1/node_modules/pixi.js/lib/rendering/renderers/canvas/CanvasRenderer.mjs"
      )
    ).toBe("pixi");

    expect(
      canvasengineManualChunks(
        "/project/node_modules/.pnpm/@pixi+layout@3.2.0/node_modules/@pixi/layout/dist/index.mjs"
      )
    ).toBe("pixi");
  });

  test("groups CanvasEngine packages in a stable CanvasEngine chunk", () => {
    expect(
      canvasengineManualChunks(
        "/project/node_modules/.pnpm/canvasengine@2.0.0-beta.58/node_modules/canvasengine/dist/index.js"
      )
    ).toBe("canvasengine");

    expect(
      canvasengineManualChunks(
        "/project/node_modules/.pnpm/@canvasengine+presets@2.0.0-beta.58/node_modules/@canvasengine/presets/dist/index.js"
      )
    ).toBe("canvasengine");
  });

  test("leaves the libraries loaded when needed in their own chunks", () => {
    const vendor = "/project/node_modules/canvasengine/dist/vendor";
    expect(canvasengineManualChunks(`${vendor}/howler/dist/howler.js`)).toBeUndefined();
    expect(canvasengineManualChunks(`${vendor}/@chenglou/pretext/dist/layout.js`)).toBeUndefined();
    expect(canvasengineManualChunks(`${vendor}/pixi-viewport/dist/pixi_viewport.js`)).toBe("canvasengine");
  });

  test("preserves user manualChunks after CanvasEngine chunks", () => {
    const manualChunks = withCanvasEngineManualChunks((id: string) => {
      if (id.includes("lodash")) return "vendor";
    });

    expect(manualChunks("/project/node_modules/pixi.js/lib/index.mjs", {})).toBe("pixi");
    expect(manualChunks("/project/node_modules/lodash-es/lodash.js", {})).toBe("vendor");
    expect(manualChunks("/project/src/main.ts", {})).toBeUndefined();
  });
});

describe("chunks with Vite 8", () => {
  const pixi = "/project/node_modules/pixi.js/lib";
  const engine = "/project/node_modules/canvasengine/dist";
  const renderers = `${pixi}/rendering/renderers`;
  const index = `${pixi}/index.mjs`;
  const detect = `${renderers}/autoDetectRenderer.mjs`;

  /** module: [static importers, dynamic importers, exports, code] */
  const graph = (gameCode = "") => {
    const modules: Record<string, [string[], string[]?, string[]?, string?]> = {
      "/project/src/main.ts": [[], [], [], gameCode],
      "/project/src/scene.ts": [[], ["/project/src/main.ts"]],
      [index]: [["/project/src/main.ts", `${engine}/index.js`]],
      [detect]: [[index]],
      [`${renderers}/gl/WebGLRenderer.mjs`]: [[index], [detect], ["WebGLRenderer"]],
      [`${renderers}/gl/GlTextureSystem.mjs`]: [[index, `${renderers}/gl/WebGLRenderer.mjs`], [], ["GlTextureSystem"]],
      [`${renderers}/gpu/WebGPURenderer.mjs`]: [[index], [detect], ["WebGPURenderer"]],
      [`${renderers}/shared/MaskSystem.mjs`]: [
        [index, `${renderers}/gl/WebGLRenderer.mjs`, `${renderers}/gpu/WebGPURenderer.mjs`],
        [],
        ["MaskSystem"],
      ],
      "/project/node_modules/earcut/earcut.js": [[detect]],
      [`${engine}/index.js`]: [["/project/src/main.ts"]],
      [`${engine}/engine/howler.js`]: [[`${engine}/index.js`]],
      [`${engine}/vendor/howler/howler.js`]: [[`${engine}/engine/howler.js`], [`${engine}/engine/libraries.js`]],
      [`${engine}/vendor/later.js`]: [[], [`${engine}/index.js`]],
      "/project/node_modules/lodash-es/lodash.js": [["/project/src/main.ts"]],
    };
    const { name } = createRuntimeChunks();
    return (id: string) =>
      name(id, {
        getModuleInfo: (module) => {
          const [importers = [], dynamicImporters = [], exports = [], code = ""] = modules[module] ?? [];
          return { isEntry: module === "/project/src/main.ts", importers, dynamicImporters, exports, code };
        },
      });
  };

  test("a renderer has its own chunk, with what only it needs", () => {
    const chunk = graph(`import { Container } from "pixi.js"`);
    expect(chunk(`${renderers}/gl/WebGLRenderer.mjs`)).toBe("pixi-webgl");
    expect(chunk(`${renderers}/gl/GlTextureSystem.mjs`)).toBe("pixi-webgl");
    expect(chunk(`${renderers}/gpu/WebGPURenderer.mjs`)).toBe("pixi-webgpu");
    expect(chunk(`${renderers}/shared/MaskSystem.mjs`)).toBe("pixi");
    expect(chunk(detect)).toBe("pixi");
  });

  test("the libraries follow the package which imports them", () => {
    const chunk = graph();
    expect(chunk("/project/node_modules/earcut/earcut.js")).toBe("pixi");
    expect(chunk("/project/node_modules/lodash-es/lodash.js")).toBeUndefined();
  });

  test("what CanvasEngine loads later stays out of its chunk", () => {
    const chunk = graph();
    expect(chunk(`${engine}/index.js`)).toBe("canvasengine");
    expect(chunk(`${engine}/vendor/later.js`)).toBeUndefined();
    expect(chunk("/project/src/scene.ts")).toBeUndefined();
  });

  test("the sound library is loaded at the start only for a game which imports Howler", () => {
    const howler = `${engine}/vendor/howler/howler.js`;
    expect(graph(`import { Sprite } from "canvasengine"`)(howler)).toBeUndefined();
    expect(graph(`import { Howler } from "canvasengine"`)(howler)).toBe("canvasengine");
    expect(graph(`import * as canvasengine from "canvasengine"; use(canvasengine)`)(howler)).toBe("canvasengine");
  });

  test.each([
    `import { WebGLRenderer } from "pixi.js"`,
    `import * as PIXI from "pixi.js"; new PIXI.WebGLRenderer()`,
    `import * as PIXI from "pixi.js"; window.PIXI = PIXI`,
  ])("a renderer the game imports itself is loaded at the start: %s", (code) => {
    const chunk = graph(code);
    expect(chunk(`${renderers}/gl/WebGLRenderer.mjs`)).toBe("pixi");
    expect(chunk(`${renderers}/gl/GlTextureSystem.mjs`)).toBe("pixi");
  });

  test.each([
    [`import { Sprite as a, type Texture } from "pixi.js"; import b from "x"`, ["Sprite", "Texture"]],
    [`import { x } from "x"; export { Text } from 'pixi.js'`, ["Text"]],
    [`import * as P from "pixi.js"; new P.Sprite(); a.P; P.Text`, ["Sprite", "Text"]],
    [`import * as P from "pixi.js"; P[name]`, "all"],
    [`export * from "pixi.js"`, "all"],
    [`import { gif } from "pixi.js/gif"`, []],
  ])("reads the names of %s", (code, names) => {
    expect(importedNames(code, "pixi.js")).toEqual(names);
  });

  const configure = (output: any, meta: any = { rolldownVersion: "1.0.0" }) => {
    const config: any = { build: { rollupOptions: { output } } };
    (canvasengine() as any).config.call({ meta }, config, { command: "build" });
    return config.build.rollupOptions.output;
  };

  test("keeps the chunks of the project, and Rollup", () => {
    expect(configure(undefined).codeSplitting.groups).toHaveLength(1);
    expect(configure({ manualChunks: () => "mine" }).codeSplitting).toBeUndefined();
    expect(configure({ manualChunks: () => "mine" }).manualChunks("/project/src/a.ts", {})).toBe("mine");
    expect(configure({ codeSplitting: false })).toEqual({ codeSplitting: false });
    expect(configure(undefined, { rollupVersion: "4" }).manualChunks).toBeTypeOf("function");
  });
});

describe("CanvasEngine Vite HMR option", () => {
  const source = `<Container />`;
  const id = "/project/src/App.ce";
  const restoreNodeEnv = (previousEnv: string | undefined) => {
    if (previousEnv === undefined) {
      delete process.env.NODE_ENV;
      return;
    }
    process.env.NODE_ENV = previousEnv;
  };

  test("wraps compiled components in hot components by default in dev", () => {
    const previousEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "dev";
    try {
      const plugin = canvasengine() as any;
      const result = plugin.transform(source, id);

      expect(result.code).toContain("createHotComponent");
      expect(result.code).toContain("import.meta.hot.accept");
    } finally {
      restoreNodeEnv(previousEnv);
    }
  });

  test("can disable compiled component HMR in dev", () => {
    const previousEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "dev";
    try {
      const plugin = canvasengine({ hmr: false }) as any;
      const result = plugin.transform(source, id);

      expect(result.code).not.toContain("createHotComponent");
      expect(result.code).not.toContain("import.meta.hot.accept");
      expect(result.code).toContain("const __ce_component = component");
    } finally {
      restoreNodeEnv(previousEnv);
    }
  });

  test.each([
    { name: "the dev server", config: { command: "serve", isProduction: false, server: {} }, hot: true },
    { name: "a build", config: { command: "build", isProduction: true, server: {} }, hot: false },
    { name: "a server without HMR", config: { command: "serve", isProduction: false, server: { hmr: false } }, hot: false },
    { name: "hmr: false", options: { hmr: false }, config: { command: "serve", isProduction: false, server: {} }, hot: false },
  ])("follows the resolved Vite config: $name", ({ options, config, hot }) => {
    const plugin = canvasengine(options) as any;
    plugin.configResolved(config);
    const { code } = plugin.transform(source, id);

    expect(code.includes("import.meta.hot.accept")).toBe(hot);
    // The runtime stays the published package
    expect(code).toContain("from 'canvasengine'");
  });
});

describe("CanvasEngine Vite component macros", () => {
  test("injects defineEmits into compiled components", () => {
    const plugin = canvasengine({ hmr: false }) as any;
    const result = plugin.transform(`<Container />`, "/project/src/App.ce");

    expect(result.code).toContain("useDefineEmits");
    expect(result.code).toContain("const defineEmits = useDefineEmits($$props)");
  });
});
