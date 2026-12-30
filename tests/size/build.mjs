// Builds the games of `games/` as a user does, with the published files of the packages.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import canvasengine from "../../packages/compiler/dist/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const packages = path.resolve(here, "../../packages");

export const games = ["basic", "weather", "full", "by-name"];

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
          if (id === "virtual:game.ce") return path.join(here, "games", `${game}.ce`);
        },
      },
    ],
    resolve: {
      alias: {
        "@canvasengine/presets": `${packages}/presets/dist/index.js`,
        canvasengine: `${packages}/core/dist/index.js`,
        "pixi.js": `${packages}/core/node_modules/pixi.js`,
      },
    },
    build: { outDir: path.join(here, "dist", game), emptyOutDir: true, reportCompressedSize: false, chunkSizeWarningLimit: 5000 },
  });
  return path.join(here, "dist", game);
}
