// Builds the games of `games/` as a user does, with the published files of the packages.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import canvasengine from "../../packages/compiler/dist/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const packages = path.resolve(here, "../../packages");

// In `node_modules`, as in a real project: the compiler looks at this path to choose the chunks
const installed = path.join(here, "node_modules");
for (const [folder, name] of [["core", "canvasengine"], ["presets", "@canvasengine/presets"]]) {
  for (const file of ["package.json", "dist"]) {
    fs.cpSync(path.join(packages, folder, file), path.join(installed, name, file), { recursive: true, force: true });
  }
}

const pixi = path.join(installed, "pixi.js");
// Made again each time: the version may have changed since the last check
fs.rmSync(pixi, { force: true, recursive: true });
fs.symlinkSync(fs.realpathSync(path.join(packages, "core/node_modules/pixi.js")), pixi, "junction");

// "await" is the "full" game, started by `main-await.ts`
export const games = ["basic", "weather", "full", "await", "by-name"];

export async function buildGame(game) {
  await build({
    root: here,
    base: "./",
    configFile: false,
    logLevel: "error",
    plugins: [
      canvasengine(),
      {
        name: "game",
        enforce: "pre",
        resolveId(id) {
          if (id === "virtual:game.ce") return path.join(here, "games", `${game === "await" ? "full" : game}.ce`);
          if (game === "await" && id.endsWith("/main.ts")) return path.join(here, "main-await.ts");
        },
      },
    ],
    build: { target: "esnext", outDir: path.join(here, "dist", game), emptyOutDir: true, reportCompressedSize: false, chunkSizeWarningLimit: 5000 },
  });
  return path.join(here, "dist", game);
}
