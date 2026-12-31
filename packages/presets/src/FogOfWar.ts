import { computed, h, isSignal, Mesh, signal, tick } from "canvasengine";
import { BufferImageSource, Geometry, Shader, UniformGroup } from "pixi.js";
import { createFogOfWarShader, fogNoise } from "./fogOfWarShader";
import { FogWalls, type FogObstacles } from "./fogOfWarWalls";
import { useReplaceableProps } from "./replaceableProps";
import { toColorNumber } from "./Weathers/particles";
import { Root } from "./Weathers/view";

type FogColor = [number, number, number, number];
type FogVisibilityState = "visible" | "explored" | "unknown";

type VisionSource = {
  x: number | (() => number);
  y: number | (() => number);
  radius: number | (() => number);
  enabled?: boolean | (() => boolean);
};

type ResolvedVisionSource = {
  x: number;
  y: number;
  radius: number;
  enabled: boolean;
};

type FogOfWarColors = {
  unknown?: FogColor;
  explored?: FogColor;
};

type FogOfWarProps = {
  mapWidth: number | (() => number);
  mapHeight: number | (() => number);
  tileSize?: number | (() => number);
  smooth?: boolean | (() => boolean);
  renderScale?: number | (() => number);
  edgeSoftness?: number | (() => number);
  visionSources?: VisionSource[] | (() => VisionSource[]);
  colors?: FogOfWarColors | (() => FogOfWarColors);
  updateHz?: number | (() => number);
  initialExplored?: boolean | (() => boolean);
  /** How much the clouds of the fog are drawn, from 0 (a plain color) to 1. Default: `1` */
  clouds?: number | (() => number);
  /** Light color of the clouds */
  cloudColor?: string | number | (() => string | number);
  /** How much the border of the vision looks like a cloud, from 0 (a perfect circle) to 1. Default: `1` */
  edgeNoise?: number | (() => number);
  /** Milliseconds for a place to appear or to go back into the fog. The controller does not wait. Default: `250` */
  fadeTime?: number | (() => number);
  controller?: FogOfWarController | (() => FogOfWarController);
  /**
   * The tiles of `tileSize` pixels which block the vision: `(tileX, tileY) => boolean`, or the rows of the map, where `0` is
   * free. It is read again at each update, so a door can open.
   */
  obstacleMap?: FogObstacles | (() => FogObstacles);
  [key: string]: unknown;
};

type FogSample = {
  clarity: number;
  explored: boolean;
};

type FogSampler = (x: number, y: number) => FogSample;

type FogControllerInternals = {
  setSampler: (sampler: FogSampler) => void;
  notifyUpdate: () => void;
};

export type FogOfWarController = {
  version: () => number;
  clarityAt: (x: number, y: number) => number;
  isVisibleAt: (x: number, y: number, threshold?: number) => boolean;
  isExploredAt: (x: number, y: number) => boolean;
  stateAt: (x: number, y: number, clearThreshold?: number) => FogVisibilityState;
};

const DEFAULT_UNKNOWN: FogColor = [0, 0, 0, 1];
const DEFAULT_EXPLORED: FogColor = [0, 0, 0, 0.55];
const DEFAULT_SAMPLE: FogSample = { clarity: 0, explored: false };
const defaultSampler: FogSampler = () => DEFAULT_SAMPLE;
const fogControllerRegistry = new WeakMap<FogOfWarController, FogControllerInternals>();

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

const smoothstep = (edge0: number, edge1: number, x: number) => {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** A part of the grid, with its last cells included. Empty when `x1 < x0`. */
type CellRect = { x0: number; y0: number; x1: number; y1: number };

const emptyRect = (): CellRect => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });

const growRect = (rect: CellRect, other: CellRect) => {
  rect.x0 = Math.min(rect.x0, other.x0);
  rect.y0 = Math.min(rect.y0, other.y0);
  rect.x1 = Math.max(rect.x1, other.x1);
  rect.y1 = Math.max(rect.y1, other.y1);
};

const resolveValue = (value: any): any => {
  if (typeof value === "function") return value();
  return value;
};

export function createFogOfWarController(): FogOfWarController {
  const revision = signal(0);
  let sampler: FogSampler = defaultSampler;

  const readSample = (x: number, y: number): FogSample => {
    revision();
    if (!Number.isFinite(x) || !Number.isFinite(y)) return DEFAULT_SAMPLE;
    return sampler(x, y);
  };

  const controller: FogOfWarController = {
    version: () => revision(),
    clarityAt: (x, y) => clamp(readSample(x, y).clarity, 0, 1),
    isVisibleAt: (x, y, threshold = 0.65) =>
      readSample(x, y).clarity >= clamp(threshold, 0, 1),
    isExploredAt: (x, y) => {
      const sample = readSample(x, y);
      return sample.explored || sample.clarity > 0;
    },
    stateAt: (x, y, clearThreshold = 0.65) => {
      const sample = readSample(x, y);
      if (sample.clarity >= clamp(clearThreshold, 0, 1)) return "visible";
      if (sample.explored || sample.clarity > 0) return "explored";
      return "unknown";
    },
  };

  fogControllerRegistry.set(controller, {
    setSampler(nextSampler) {
      sampler = typeof nextSampler === "function" ? nextSampler : defaultSampler;
    },
    notifyUpdate() {
      revision.update((value: number) => value + 1);
    },
  });

  return controller;
}

const toColorBytes = (input: FogColor, fallback: FogColor) => {
  const value = Array.isArray(input) ? input : fallback;
  const [r, g, b, a] = value;
  const normalize = (n: number, alpha = false) => {
    if (!Number.isFinite(n)) return alpha ? 255 : 0;
    if (n >= 0 && n <= 1) return Math.round(n * 255);
    return clamp(Math.round(n), 0, 255);
  };
  return {
    r: normalize(r),
    g: normalize(g),
    b: normalize(b),
    a: normalize(a, true),
  };
};

const resolveSources = (input: VisionSource[] | (() => VisionSource[])) => {
  const raw = resolveValue(input);
  if (!Array.isArray(raw)) return [];
  return raw;
};

/** `obstacleMap` can be a function to call for each tile: the reader of the props must not call it to get its value. */
const keepObstacleMap = (options: any): any => {
  const given = (isSignal(options) ? options() : options) ?? {};
  const { obstacleMap } = given;
  if (obstacleMap === undefined) return given;
  return { ...given, obstacleMap: () => (isSignal(obstacleMap) ? obstacleMap() : obstacleMap) };
};

export function FogOfWar(options: FogOfWarProps) {
  const { props, rest } = useReplaceableProps(keepObstacleMap(options), {
    mapWidth: undefined,
    mapHeight: undefined,
    tileSize: 32,
    smooth: true,
    renderScale: 2,
    edgeSoftness: 22,
    visionSources: [],
    colors: {},
    updateHz: 15,
    clouds: 1,
    cloudColor: "#4a5a74",
    edgeNoise: 1,
    fadeTime: 250,
    initialExplored: false,
    controller: undefined,
    obstacleMap: undefined,
  });
  const {
    mapWidth,
    mapHeight,
    tileSize,
    smooth,
    renderScale,
    edgeSoftness,
    visionSources,
    colors,
    updateHz,
    clouds,
    cloudColor,
    edgeNoise,
    fadeTime,
    initialExplored,
    controller,
    obstacleMap,
  } = props;

  const walls = new FogWalls();
  let hasWalls = false;

  let fogSource: BufferImageSource | null = null;
  let pixelData = new Uint8Array(4);
  let visibilityNow = new Float32Array(0);
  let explored = new Uint8Array(0);
  // What is drawn: it follows the vision and the memory little by little
  let memory = new Float32Array(0);
  let shownVision = new Float32Array(0);
  let shownMemory = new Float32Array(0);
  let fading = false;
  // Only these cells are read again: a large map costs no more than a small one
  let visionRect = emptyRect();
  let dirtyRect = emptyRect();
  let gridWidth = 1;
  let gridHeight = 1;
  let cellCount = 1;
  let cachedMapWidth = 1;
  let cachedMapHeight = 1;
  let cachedTileSize = 1;
  let cachedCellSize = 1;
  let cachedRenderScale = 1;
  let accumulatorMs = 0;
  let forceRefresh = true;
  // A new map is shown at once, without fading
  let snapNext = true;
  let time = 0;
  let activeController: FogOfWarController | null = null;
  let activeControllerInternals: FogControllerInternals | null = null;
  let previousSourcesSnapshot: number[] = [];

  const uniforms = new UniformGroup({
    uMapSize: { value: [1, 1], type: "vec2<f32>" },
    uGridCells: { value: [1, 1], type: "vec2<f32>" },
    uCellSize: { value: 1, type: "f32" },
    uTime: { value: 0, type: "f32" },
    uSmooth: { value: 1, type: "f32" },
    uClouds: { value: 1, type: "f32" },
    uEdgeNoise: { value: 1, type: "f32" },
    uEdgeWidth: { value: 22, type: "f32" },
    uUnknown: { value: [0, 0, 0, 1], type: "vec4<f32>" },
    uExplored: { value: [0, 0, 0, 0.55], type: "vec4<f32>" },
    uCloudColor: { value: [0, 0, 0], type: "vec3<f32>" },
  });
  let shader: Shader | null = null;

  const resolveRenderScale = () => {
    const smoothEnabled = resolveValue(smooth) !== false;
    const fallback = smoothEnabled ? 2 : 1;
    const value = Number(resolveValue(renderScale));
    if (!Number.isFinite(value)) return fallback;
    return clamp(Math.round(value), 1, 8);
  };

  const resolveEdgeSoftness = () => {
    if (resolveValue(smooth) === false) return 0;
    const value = Number(resolveValue(edgeSoftness));
    if (!Number.isFinite(value)) return Math.max(cachedCellSize * 0.9, 2);
    return Math.max(0, value);
  };

  const resolveController = () => {
    const value = resolveValue(controller);
    return value && typeof value === "object"
      ? (value as FogOfWarController)
      : undefined;
  };

  const resolveVisionSources = (): ResolvedVisionSource[] => {
    const sources = resolveSources(visionSources);
    const resolved: ResolvedVisionSource[] = [];
    for (let i = 0; i < sources.length; i++) {
      const source = sources[i];
      resolved.push({
        x: Number(resolveValue(source.x)),
        y: Number(resolveValue(source.y)),
        radius: Number(resolveValue(source.radius)),
        enabled: resolveValue(source.enabled) !== false,
      });
    }
    return resolved;
  };

  const didSourcesChange = (sources: ResolvedVisionSource[]) => {
    const snapshot = new Array(sources.length * 4);
    let index = 0;
    for (let i = 0; i < sources.length; i++) {
      const source = sources[i];
      snapshot[index++] = source.x;
      snapshot[index++] = source.y;
      snapshot[index++] = source.radius;
      snapshot[index++] = source.enabled ? 1 : 0;
    }

    let changed = snapshot.length !== previousSourcesSnapshot.length;
    if (!changed) {
      for (let i = 0; i < snapshot.length; i++) {
        const next = snapshot[i];
        const prev = previousSourcesSnapshot[i];
        if (Number.isNaN(next) !== Number.isNaN(prev) || Math.abs(next - prev) > 0.01) {
          changed = true;
          break;
        }
      }
    }

    previousSourcesSnapshot = snapshot;
    return changed;
  };

  const sampleFog = (worldX: number, worldY: number): FogSample => {
    if (
      !Number.isFinite(worldX) ||
      !Number.isFinite(worldY) ||
      cellCount <= 0 ||
      gridWidth <= 0 ||
      gridHeight <= 0
    ) {
      return DEFAULT_SAMPLE;
    }

    const safeX = clamp(worldX, 0, Math.max(0, cachedMapWidth - 1));
    const safeY = clamp(worldY, 0, Math.max(0, cachedMapHeight - 1));
    const cellX = Math.min(gridWidth - 1, Math.max(0, Math.floor(safeX / cachedCellSize)));
    const cellY = Math.min(gridHeight - 1, Math.max(0, Math.floor(safeY / cachedCellSize)));
    const index = cellY * gridWidth + cellX;

    return {
      clarity: clamp(visibilityNow[index] ?? 0, 0, 1),
      explored: explored[index] === 1,
    };
  };

  const syncController = (notify: boolean) => {
    const nextController = resolveController() ?? null;
    if (nextController !== activeController) {
      if (activeControllerInternals) {
        activeControllerInternals.setSampler(defaultSampler);
      }
      activeController = nextController;
      activeControllerInternals = activeController
        ? fogControllerRegistry.get(activeController) ?? null
        : null;
      notify = true;
    }
    // A tracked loop makes a copy of this component when its item changes, and the copy takes the controller
    activeControllerInternals?.setSampler(sampleFog);
    if (notify && activeControllerInternals) {
      activeControllerInternals.notifyUpdate();
    }
  };

  const updateUniforms = () => {
    const rawColors = resolveValue(colors) || {};
    const toUniform = (input: FogColor | undefined, fallback: FogColor) => {
      const { r, g, b, a } = toColorBytes(input as FogColor, fallback);
      return [r / 255, g / 255, b / 255, a / 255];
    };
    const amount = (value: unknown) => clamp(Number(resolveValue(value)) || 0, 0, 1);
    const light = toColorNumber(resolveValue(cloudColor));
    const smoothEnabled = resolveValue(smooth) !== false;
    Object.assign(uniforms.uniforms, {
      uMapSize: [cachedMapWidth, cachedMapHeight],
      uGridCells: [gridWidth, gridHeight],
      uCellSize: cachedCellSize,
      uTime: time,
      uSmooth: smoothEnabled ? 1 : 0,
      uClouds: amount(clouds),
      uEdgeNoise: amount(edgeNoise),
      uEdgeWidth: Math.min(resolveEdgeSoftness(), 80),
      uUnknown: toUniform(rawColors.unknown, DEFAULT_UNKNOWN),
      uExplored: toUniform(rawColors.explored, DEFAULT_EXPLORED),
      uCloudColor: [((light >> 16) & 255) / 255, ((light >> 8) & 255) / 255, (light & 255) / 255],
    });
    if (fogSource) fogSource.scaleMode = smoothEnabled ? "linear" : "nearest";
  };

  /** Moves the picture towards the vision, and sends it to the graphics card. */
  const drawFog = (elapsedMs: number) => {
    const duration = Math.max(0, Number(resolveValue(fadeTime)) || 0);
    // The rest of the way after `duration` is under one percent
    const rate = duration > 0 ? 1 - Math.exp((-elapsedMs * 4.6) / duration) : 1;
    let changed = elapsedMs === Infinity;
    fading = false;
    const { x0, y0, x1, y1 } = dirtyRect;
    for (let y = y0; y <= y1; y++) {
      for (let i = y * gridWidth + x0, end = y * gridWidth + x1; i <= end; i++) {
        const vision = visibilityNow[i] - shownVision[i];
        const known = memory[i] - shownMemory[i];
        if (vision !== 0) {
          if (rate === 1 || Math.abs(vision) < 0.004) shownVision[i] = visibilityNow[i];
          else {
            shownVision[i] += vision * rate;
            fading = true;
          }
        }
        if (known !== 0) {
          if (rate === 1 || known < 0.004) shownMemory[i] = memory[i];
          else {
            shownMemory[i] += known * rate;
            fading = true;
          }
        }
        if (vision === 0 && known === 0 && elapsedMs !== Infinity) continue;
        changed = true;
        pixelData[i * 4] = shownVision[i] * 255 + 0.5;
        pixelData[i * 4 + 1] = shownMemory[i] * 255 + 0.5;
      }
    }
    if (!fading) dirtyRect = emptyRect();
    if (changed) fogSource?.update();
  };

  const resizeFogBuffers = (
    nextMapWidth: number,
    nextMapHeight: number,
    nextTileSize: number,
    nextRenderScale: number
  ) => {
    cachedMapWidth = Math.max(1, Math.floor(nextMapWidth));
    cachedMapHeight = Math.max(1, Math.floor(nextMapHeight));
    cachedTileSize = Math.max(1, Math.floor(nextTileSize));
    cachedRenderScale = clamp(nextRenderScale, 1, 8);
    cachedCellSize = Math.max(1, cachedTileSize / cachedRenderScale);
    gridWidth = Math.max(1, Math.ceil(cachedMapWidth / cachedCellSize));
    gridHeight = Math.max(1, Math.ceil(cachedMapHeight / cachedCellSize));
    cellCount = gridWidth * gridHeight;

    visibilityNow = new Float32Array(cellCount);
    explored = new Uint8Array(cellCount);
    memory = new Float32Array(cellCount);
    shownVision = new Float32Array(cellCount);
    shownMemory = new Float32Array(cellCount);
    if (resolveValue(initialExplored)) {
      explored.fill(1);
      memory.fill(1);
      shownMemory.fill(1);
    }

    visionRect = emptyRect();
    dirtyRect = { x0: 0, y0: 0, x1: gridWidth - 1, y1: gridHeight - 1 };
    pixelData = new Uint8Array(cellCount * 4);
    const previousSource = fogSource;
    fogSource = new BufferImageSource({
      resource: pixelData,
      width: gridWidth,
      height: gridHeight,
      format: "rgba8unorm",
      alphaMode: "no-premultiply-alpha",
      addressMode: "clamp-to-edge",
    });
    if (shader) {
      shader.resources.uGrid = fogSource;
      shader.resources.uGridSampler = fogSource.style;
    }
    previousSource?.destroy();
    snapNext = true;
    forceRefresh = true;
  };

  const drawVisionCircle = (source: ResolvedVisionSource, featherCells: number) => {
    if (
      source.enabled === false ||
      !Number.isFinite(source.x) ||
      !Number.isFinite(source.y) ||
      !Number.isFinite(source.radius) ||
      source.radius <= 0
    ) {
      return;
    }

    const x = source.x;
    const y = source.y;
    const radius = source.radius;
    const radiusInCells = radius / cachedCellSize;
    const innerRadius = Math.max(0, radiusInCells - featherCells);
    const outerRadius = Math.max(radiusInCells, radiusInCells + featherCells);
    const innerRadiusSq = innerRadius * innerRadius;
    const outerRadiusSq = outerRadius * outerRadius;

    const minX = Math.max(0, Math.floor(x / cachedCellSize - outerRadius));
    const maxX = Math.min(gridWidth - 1, Math.ceil(x / cachedCellSize + outerRadius));
    const minY = Math.max(0, Math.floor(y / cachedCellSize - outerRadius));
    const maxY = Math.min(gridHeight - 1, Math.ceil(y / cachedCellSize + outerRadius));

    if (maxX < minX || maxY < minY) return;
    growRect(visionRect, { x0: minX, y0: minY, x1: maxX, y1: maxY });

    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        const centerX = (tx + 0.5) * cachedCellSize;
        const centerY = (ty + 0.5) * cachedCellSize;
        const dx = centerX - x;
        const dy = centerY - y;
        const distanceSq = (dx * dx + dy * dy) / (cachedCellSize * cachedCellSize);
        if (distanceSq > outerRadiusSq) continue;

        let clarity = 1;
        if (outerRadius > innerRadius && distanceSq > innerRadiusSq) {
          const distance = Math.sqrt(distanceSq);
          const fade = smoothstep(innerRadius, outerRadius, distance);
          clarity = 1 - fade;
        }
        if (clarity <= 0.001) continue;

        const index = ty * gridWidth + tx;
        // Another source already shows it: no need to look for walls
        if (clarity <= visibilityNow[index]) continue;
        if (hasWalls && !walls.isSeen(x, y, centerX, centerY)) continue;
        visibilityNow[index] = clarity;
        if (clarity > memory[index]) memory[index] = clarity;
        if (clarity > 0.02) explored[index] = 1;
      }
    }
  };

  const rasterizeFog = (resolvedSources?: ResolvedVisionSource[]) => {
    for (let y = visionRect.y0; y <= visionRect.y1; y++) {
      visibilityNow.fill(0, y * gridWidth + visionRect.x0, y * gridWidth + visionRect.x1 + 1);
    }
    growRect(dirtyRect, visionRect);
    visionRect = emptyRect();
    const sources = resolvedSources ?? resolveVisionSources();
    const featherCells = resolveEdgeSoftness() / cachedCellSize;
    hasWalls = walls.reset(obstacleMap(), cachedTileSize, cachedMapWidth, cachedMapHeight);
    for (let i = 0; i < sources.length; i++) {
      drawVisionCircle(sources[i], featherCells);
    }
    growRect(dirtyRect, visionRect);

    syncController(true);
  };

  const initialMapWidth = Number(resolveValue(mapWidth)) || 1;
  const initialMapHeight = Number(resolveValue(mapHeight)) || 1;
  const initialTileSize = Number(resolveValue(tileSize)) || 32;
  const initialRenderScale = resolveRenderScale();
  resizeFogBuffers(initialMapWidth, initialMapHeight, initialTileSize, initialRenderScale);
  rasterizeFog();
  drawFog(Infinity);
  snapNext = false;
  shader = new Shader({
    glProgram: createFogOfWarShader(),
    resources: {
      uniforms,
      uGrid: fogSource!,
      uGridSampler: fogSource!.style,
      uNoise: fogNoise(),
      uNoiseSampler: fogNoise().style,
    },
  });
  updateUniforms();

  tick(({ deltaTime }) => {
    const elapsed = Math.min(deltaTime ?? 16.67, 100);
    time += elapsed / 1000;

    const mw = Math.max(1, Number(resolveValue(mapWidth)) || 1);
    const mh = Math.max(1, Number(resolveValue(mapHeight)) || 1);
    const ts = Math.max(1, Number(resolveValue(tileSize)) || 32);
    const rs = resolveRenderScale();
    if (
      mw !== cachedMapWidth ||
      mh !== cachedMapHeight ||
      ts !== cachedTileSize ||
      rs !== cachedRenderScale
    ) {
      resizeFogBuffers(mw, mh, ts, rs);
    }
    syncController(false);
    const resolvedSources = resolveVisionSources();
    const sourcesChanged = didSourcesChange(resolvedSources);
    if (sourcesChanged) {
      // Keep vision movement visually smooth even with low updateHz.
      forceRefresh = true;
    }

    const hz = Math.max(1, Number(resolveValue(updateHz)) || 15);
    const intervalMs = 1000 / hz;
    accumulatorMs += deltaTime;

    if (forceRefresh || sourcesChanged || accumulatorMs >= intervalMs) {
      accumulatorMs = 0;
      forceRefresh = false;
      rasterizeFog(resolvedSources);
      drawFog(snapNext ? Infinity : elapsed);
      snapNext = false;
    } else if (fading) drawFog(elapsed);
    updateUniforms();
  });

  return h(
    Root,
    rest,
    h(Mesh, {
      geometry: new Geometry({
        attributes: { aPosition: [0, 0, 1, 0, 1, 1, 0, 1], aUV: [0, 0, 1, 0, 1, 1, 0, 1] },
        indexBuffer: [0, 1, 2, 0, 2, 3],
      }),
      shader,
      width: computed(() => Math.max(1, Number(resolveValue(mapWidth)) || 1)),
      height: computed(() => Math.max(1, Number(resolveValue(mapHeight)) || 1)),
    } as any)
  );
}
