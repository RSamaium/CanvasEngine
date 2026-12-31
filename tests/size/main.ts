import { bootstrapCanvas } from "canvasengine";
// @ts-ignore: one of the games, given by build.mjs
import Game from "virtual:game.ce";

(window as any).started = bootstrapCanvas(document.getElementById("root"), Game);
