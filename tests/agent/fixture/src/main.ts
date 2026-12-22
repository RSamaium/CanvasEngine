import { bootstrapCanvas } from "canvasengine";
import Game from "./game.ce";

const query = new URLSearchParams(location.search);
const wait = Number(query.get("timer"));
if (wait) await new Promise((resolve) => setTimeout(resolve, wait));

bootstrapCanvas(document.getElementById("root"), Game);
