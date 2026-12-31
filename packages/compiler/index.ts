import { createFilter } from "vite";
import fs from "fs";
import pkg from "peggy";
import path from "path";
import * as ts from "typescript";
import { fileURLToPath } from 'url';
import { keepComponentsByName } from "./src/by-name";
import { compileCe } from "./src/compile";
import { scopeStyles } from "./src/style";

export type {
  CompileMetadata,
  CompileResult,
  CompilerDiagnostic,
  SfcAttributeValue,
  SfcBlock,
  SfcDescriptor,
  SourcePosition,
  SourceSpan,
  TemplateProgram,
} from "./src/types";

const { generate } = pkg;

const DEV_SRC = "../../src"
let cachedTemplateParser: any;

function getTemplateParser(): any {
  if (cachedTemplateParser) return cachedTemplateParser;

  const filename = fileURLToPath(import.meta.url);
  const dirname = path.dirname(filename);
  const grammar = fs.readFileSync(path.join(dirname, "grammar2.pegjs"), "utf8");
  cachedTemplateParser = generate(grammar);
  return cachedTemplateParser;
}

export type ManualChunksFunction = (id: string, meta: any) => string | void;
export type ManualChunksOption = ManualChunksFunction | Record<string, string[]>;

function normalizeModuleId(id: string): string {
  return id.replace(/\\/g, "/");
}

function matchesAnyModule(id: string, modules: string[]): boolean {
  return modules.some((moduleId) => id === moduleId || id.includes(moduleId));
}

/** The libraries CanvasEngine loads with an `import()`: they must stay out of its chunk. */
const LOADED_LATER = /\/canvasengine\/dist\/vendor\/(?:howler|joypad\.js|@chenglou\/pretext|@pixi\/layout|yoga-layout)\//;

/**
 * Groups CanvasEngine and Pixi runtime modules into stable production chunks.
 *
 * Pixi registers renderer extensions during module evaluation. Keeping Pixi and
 * CanvasEngine dependencies out of the app entry chunk avoids Rollup/Vite split
 * chunks that can create circular ESM initialization in production builds.
 */
export function canvasengineManualChunks(id: string): string | void {
  const normalizedId = normalizeModuleId(id);
  if (LOADED_LATER.test(normalizedId)) return;

  if (
    normalizedId.includes("/node_modules/pixi.js/") ||
    normalizedId.includes("/node_modules/.pnpm/pixi.js@") ||
    normalizedId.includes("/node_modules/@pixi/") ||
    normalizedId.includes("/node_modules/.pnpm/@pixi+") ||
    normalizedId.includes("/node_modules/pixi-") ||
    normalizedId.includes("/node_modules/.pnpm/pixi-")
  ) {
    return "pixi";
  }

  if (
    normalizedId.includes("/node_modules/canvasengine/") ||
    normalizedId.includes("/node_modules/.pnpm/canvasengine@") ||
    normalizedId.includes("/node_modules/@canvasengine/") ||
    normalizedId.includes("/node_modules/.pnpm/@canvasengine+")
  ) {
    return "canvasengine";
  }
}

function callManualChunks(manualChunks: ManualChunksOption | undefined, id: string, meta: any): string | void {
  if (!manualChunks) return;

  if (typeof manualChunks === "function") {
    return manualChunks(id, meta);
  }

  const normalizedId = normalizeModuleId(id);
  for (const [chunkName, modules] of Object.entries(manualChunks)) {
    if (matchesAnyModule(normalizedId, modules.map(normalizeModuleId))) {
      return chunkName;
    }
  }
}

export function withCanvasEngineManualChunks(
  manualChunks?: ManualChunksOption
): ManualChunksFunction {
  return (id, meta) => {
    return canvasengineManualChunks(id) ?? callManualChunks(manualChunks, id, meta);
  };
}

type GetModuleInfo = (id: string) =>
  | {
      isEntry?: boolean;
      code?: string | null;
      exports?: readonly string[] | null;
      importers?: readonly string[];
      dynamicImporters?: readonly string[];
    }
  | null
  | undefined;

const FROM = {
  "pixi.js": /\b(?:import|export)\b([^;"'()]*?)from\s*["']pixi\.js["']/g,
  canvasengine: /\b(?:import|export)\b([^;"'()]*?)from\s*["']canvasengine["']/g,
};

/** The names a module takes from a package, or "all" when they are not known. */
export function importedNames(code: string, source: "pixi.js" | "canvasengine"): string[] | "all" {
  const names: string[] = [];
  for (const [statement, clause] of code.matchAll(FROM[source])) {
    const namespace = /\*\s*as\s+([\w$]+)/.exec(clause)?.[1];
    if (clause.includes("*") && (!namespace || statement.startsWith("export"))) return "all";
    if (namespace) {
      // `PIXI.Sprite` tells the name, `PIXI[name]` or `use(PIXI)` do not
      const name = namespace.replace(/\$/g, "\\$");
      const rest = code.replace(statement, "");
      for (const [, member] of rest.matchAll(new RegExp(`(?<![\\w$.])${name}(?![\\w$])(?:\\s*\\??\\.\\s*([\\w$]+))?`, "g"))) {
        if (!member) return "all";
        names.push(member);
      }
    }
    const list = /\{([^}]*)\}/.exec(clause)?.[1] ?? "";
    names.push(...list.split(",").map((name) => name.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0]).filter(Boolean));
  }
  return names;
}

/** The files which only export the rest of PixiJS: being there does not tell that a module is used. */
const isPixiIndex = (id: string) => /\/pixi\.js\/lib\/(?:rendering\/)?index\.mjs$/.test(normalizeModuleId(id));

/** `Howler` and `Howl`, exported by CanvasEngine: most games do not import them, and the sound library is then loaded later. */
const isHowlerExport = (id: string) => /\/canvasengine\/dist\/engine\/howler\.js$/.test(normalizeModuleId(id));

/** The renderers PixiJS loads with an `import()`, once it knows what the browser can do. */
const RENDERERS: [RegExp, string][] = [
  [/\/pixi\.js\/lib\/rendering\/renderers\/gl\/WebGLRenderer\.mjs$/, "pixi-webgl"],
  [/\/pixi\.js\/lib\/rendering\/renderers\/gpu\/WebGPURenderer\.mjs$/, "pixi-webgpu"],
  [/\/pixi\.js\/lib\/rendering\/renderers\/canvas\/CanvasRenderer\.mjs$/, "pixi-canvas"],
];

/**
 * Chooses the chunks of a production build:
 * - `pixi-webgl`, `pixi-webgpu` and `pixi-canvas`: what only one renderer needs. A game downloads the one it uses.
 * - `pixi`: the rest of PixiJS and its libraries. It must not import another chunk of the game: PixiJS registers its
 *   extensions when its modules are evaluated, and a cycle makes it fail with "Invalid extension type".
 * - `canvasengine`: CanvasEngine and its libraries, without the parts it loads with an `import()`.
 */
export function createRuntimeChunks() {
  const chunks = new Map<string, string | undefined>();
  const start = new Map<string, boolean>();
  let imported: Set<string> | "all" | undefined;

  /** Whether the game, or a library, imports the module by its name from `pixi.js`. */
  const isImportedByName = (id: string, getModuleInfo: GetModuleInfo) => {
    const info = getModuleInfo(id);
    const indexes = info?.importers?.filter(isPixiIndex) ?? [];
    if (!indexes.length) return false;
    if (!imported) {
      const importers = new Set(indexes.flatMap((index) => [index, ...(getModuleInfo(index)?.importers ?? [])]));
      const names = [...importers]
        .filter((importer) => !isPixiIndex(importer))
        .map((importer) => importedNames(getModuleInfo(importer)?.code ?? "", "pixi.js"));
      imported = names.includes("all") ? "all" : new Set((names as string[][]).flat());
    }
    return imported === "all" || !!info?.exports?.some((name) => (imported as Set<string>).has(name));
  };

  /** Goes up the static imports from a module, until `stop` answers true. */
  const climb = (id: string, getModuleInfo: GetModuleInfo, stop: (id: string, importers: readonly string[]) => boolean) => {
    const visited = new Set([id]);
    const queue = [id];
    while (queue.length) {
      const current = queue.pop()!;
      const importers = (getModuleInfo(current)?.importers ?? []).filter(
        (importer) => !isPixiIndex(importer) && !(isHowlerExport(importer) && !isHowlerImported(importer, getModuleInfo))
      );
      if (stop(current, importers)) return true;
      for (const importer of importers) {
        if (visited.has(importer)) continue;
        visited.add(importer);
        queue.push(importer);
      }
    }
    return false;
  };

  /** The chunk of the only renderer which needs a module of PixiJS, or `pixi`. */
  const pixiChunk = (id: string, getModuleInfo: GetModuleInfo) => {
    const renderers = new Set<string>();
    const isShared = climb(id, getModuleInfo, (current, importers) => {
      if (isImportedByName(current, getModuleInfo)) return true;
      const renderer = RENDERERS.find(([path]) => path.test(normalizeModuleId(current)))?.[1];
      if (renderer) renderers.add(renderer);
      return renderers.size > 1 || (!renderer && !importers.length);
    });
    return isShared ? "pixi" : [...renderers][0] ?? "pixi";
  };

  /** Whether the game imports `Howler` or `Howl` from `canvasengine`. */
  const isHowlerImported = (id: string, getModuleInfo: GetModuleInfo) =>
    (getModuleInfo(id)?.importers ?? []).some((index) => {
      const info = getModuleInfo(index);
      if (info?.dynamicImporters?.length) return true;
      return info?.importers?.some((importer) => {
        const names = importedNames(getModuleInfo(importer)?.code ?? "", "canvasengine");
        return names === "all" || names.includes("Howler") || names.includes("Howl");
      });
    });

  const isLoadedAtStart = (id: string, getModuleInfo: GetModuleInfo) => {
    let found = start.get(id);
    if (found === undefined) {
      found = climb(id, getModuleInfo, (current, importers) => {
        const info = getModuleInfo(current);
        return start.get(current) === true || !!info?.isEntry || (!importers.length && !info?.dynamicImporters?.length);
      });
      start.set(id, found);
    }
    return found;
  };

  return {
    name(id: string, context: { getModuleInfo: GetModuleInfo }): string | undefined {
      if (chunks.has(id)) return chunks.get(id);
      const getModuleInfo: GetModuleInfo = (moduleId) => context.getModuleInfo(moduleId);
      const isPartOf = (name: string) => climb(id, getModuleInfo, (current) => canvasengineManualChunks(current) === name);
      let chunk: string | undefined;
      if (isPartOf("pixi")) chunk = pixiChunk(id, getModuleInfo);
      else if (isPartOf("canvasengine") && isLoadedAtStart(id, getModuleInfo)) chunk = "canvasengine";
      chunks.set(id, chunk);
      return chunk;
    },
    /** Forgets the modules of the previous build, in watch mode. */
    reset() {
      chunks.clear();
      start.clear();
      imported = undefined;
    },
  };
}

function applyCanvasEngineManualChunks(
  config: any,
  isRolldown: boolean,
  runtimeChunks: ReturnType<typeof createRuntimeChunks>
): void {
  config.build ??= {};
  // Vite 8 has both names for the same options
  const key = config.build.rolldownOptions?.output && !config.build.rollupOptions?.output ? "rolldownOptions" : "rollupOptions";
  config.build[key] ??= {};

  const output = config.build[key].output;
  // The entry of a library keeps its exact exports, which Rolldown refuses with the groups below
  const signatures = config.build[key].preserveEntrySignatures;
  const keepsExports = signatures === undefined ? !!config.build.lib : signatures !== false && signatures !== "allow-extension";
  const applyToOutput = (outputOptions: any = {}) => {
    if (outputOptions.codeSplitting !== undefined || outputOptions.advancedChunks) return outputOptions;
    if (isRolldown && !outputOptions.manualChunks && !keepsExports) {
      return {
        ...outputOptions,
        codeSplitting: {
          // Otherwise the index of PixiJS brings all its renderers in the group
          includeDependenciesRecursively: false,
          groups: [{ name: runtimeChunks.name }],
        },
      };
    }
    return { ...outputOptions, manualChunks: withCanvasEngineManualChunks(outputOptions.manualChunks) };
  };

  config.build[key].output = Array.isArray(output)
    ? output.map(applyToOutput)
    : applyToOutput(output);
}


/**
 * Vite plugin to load shader files (.frag, .vert, .wgsl) as text strings
 * 
 * This plugin allows importing shader files directly as string literals in your code.
 * It supports fragment shaders (.frag), vertex shaders (.vert), and WebGPU shaders (.wgsl).
 * The content is loaded as a raw string and can be used directly with graphics APIs.
 * 
 * @returns {object} - Vite plugin configuration object
 * 
 * @example
 * ```typescript
 * // In your vite.config.ts
 * import { shaderLoader } from './path/to/compiler'
 * 
 * export default defineConfig({
 *   plugins: [shaderLoader()]
 * })
 * 
 * // In your code
 * import fragmentShader from './shader.frag'
 * import vertexShader from './shader.vert'
 * import computeShader from './shader.wgsl'
 * 
 * console.log(fragmentShader) // Raw shader code as string
 * ```
 */
export function shaderLoader() {
  const filter = createFilter(/\.(frag|vert|wgsl)$/);

  return {
    name: "vite-plugin-shader-loader",
    transform(code: string, id: string) {
      if (!filter(id)) return;

      // Escape the shader code to be safely embedded in a JavaScript string
      const escapedCode = code
        .replace(/\\/g, '\\\\')  // Escape backslashes
        .replace(/`/g, '\\`')    // Escape backticks
        .replace(/\$/g, '\\$');  // Escape dollar signs

      // Return the shader content as a default export string
      return {
        code: `export default \`${escapedCode}\`;`,
        map: null,
      };
    },
  };
}

export interface CanvasEnginePluginOptions {
  /**
   * Wrap compiled `.ce` components with CanvasEngine hot component support in
   * dev. Set to false to let Vite reload the module/page instead.
   *
   * @default true
   */
  hmr?: boolean;
}

export default function canvasengine(options: CanvasEnginePluginOptions = {}) {
  const filter = createFilter("**/*.ce");
  const parser = getTemplateParser();
  // Internal: resolves the runtime from the sources of this repository
  const isDev = process.env.NODE_ENV === "dev";
  let useHmr = isDev && options.hmr !== false;
  const runtimeChunks = createRuntimeChunks();
  let isBuild = false;

  return {
    name: "vite-plugin-ce",
    buildStart() {
      runtimeChunks.reset();
    },
    config(this: any, config: any, { command }: any) {
      if (command === "build") {
        applyCanvasEngineManualChunks(config, !!this?.meta?.rolldownVersion, runtimeChunks);
      }
    },
    configResolved(config: any) {
      useHmr =
        options.hmr !== false &&
        config.command === "serve" &&
        !config.isProduction &&
        config.server?.hmr !== false;
      isBuild = config.command === "build";
    },
    transform(code: string, id: string) {
      if (!filter(id)) {
        if (!isBuild || !/\.[cm]?[jt]sx?(?:\?|$)/.test(id)) return null;
        const kept = keepComponentsByName(code);
        return kept === code ? null : { code: kept, map: null };
      }

      const result = compileCe(code, id, {
        parser,
        transpile: (script) =>
          ts.transpileModule(script, {
            compilerOptions: {
              module: ts.ModuleKind.Preserve,
            },
          }).outputText,
        runtime: isDev ? DEV_SRC : "canvasengine",
        hot: useHmr,
        scopeStyles,
      });
      return isBuild ? { ...result, code: keepComponentsByName(result.code) } : result;
    },
  };
}
