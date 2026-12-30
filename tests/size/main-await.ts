import { bootstrapCanvas } from "canvasengine";

// A page which waits for a scene, then for the canvas: the files loaded later must not need the file which waits for them
// @ts-ignore: one of the games, given by build.mjs
const { default: Game } = await import("virtual:game.ce");
(window as any).started = await bootstrapCanvas(document.getElementById("root"), Game);
