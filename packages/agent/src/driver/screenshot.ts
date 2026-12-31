import type { Box } from "./inspect";

/** Copies the scene, or a part of it, as it is now. HTML elements placed over the canvas are not in the image. */
export function copyCanvas(app: any, box: Box = { x: 0, y: 0, width: app.screen.width, height: app.screen.height }): HTMLCanvasElement {
  // Read in the same task as the render: the browser clears the drawing buffer afterwards
  app.renderer.render(app.stage);
  const canvas: HTMLCanvasElement = app.canvas;
  const ratio = canvas.width / app.screen.width;
  const output = document.createElement("canvas");
  output.width = Math.max(1, Math.round(box.width * ratio));
  output.height = Math.max(1, Math.round(box.height * ratio));
  output.getContext("2d")!.drawImage(canvas, -Math.round(box.x * ratio), -Math.round(box.y * ratio));
  return output;
}

/** Draws the scene, or a part of it, and returns it as a PNG data URL. */
export const captureCanvas = (app: any, box?: Box): string => copyCanvas(app, box).toDataURL("image/png");

/** One view of a film. `image` is `null` when there was nothing to show. */
export interface Shot {
  image: HTMLCanvasElement | null;
  label: string;
}

/** Size of the whole sheet, small enough to be read by a model without being reduced again. */
const MAX_WIDTH = 1280;
const MAX_HEIGHT = 960;
const LABEL_HEIGHT = 18;
const GAP = 4;

/** Puts the views in one image, from left to right then from top to bottom, each under its label. */
export function composeSheet(shots: Shot[]): string {
  const columns = shots.length <= 3 ? shots.length : Math.ceil(Math.sqrt(shots.length));
  const rows = Math.ceil(shots.length / columns);
  const widest = Math.max(1, ...shots.map(({ image }) => image?.width ?? 0));
  const highest = Math.max(1, ...shots.map(({ image }) => image?.height ?? 0));
  const fit = Math.min(
    (MAX_WIDTH / columns - GAP) / widest,
    (MAX_HEIGHT / rows - GAP - LABEL_HEIGHT) / highest,
    8,
  );
  // A small element is enlarged by a whole number, so that its pixels stay square
  const scale = fit > 1 ? Math.floor(fit) : fit;
  const width = Math.max(110, Math.round(widest * scale));
  const height = Math.round(highest * scale);

  const sheet = document.createElement("canvas");
  sheet.width = columns * (width + GAP) + GAP;
  sheet.height = rows * (height + LABEL_HEIGHT + GAP) + GAP;
  const context = sheet.getContext("2d")!;
  context.fillStyle = "#3a3a3a";
  context.fillRect(0, 0, sheet.width, sheet.height);
  context.imageSmoothingEnabled = scale < 1;
  context.imageSmoothingQuality = "high";
  context.font = "12px monospace";
  context.textBaseline = "middle";

  shots.forEach(({ image, label }, index) => {
    const left = GAP + (index % columns) * (width + GAP);
    const top = GAP + Math.floor(index / columns) * (height + LABEL_HEIGHT + GAP);
    context.fillStyle = "#ffffff";
    context.fillText(label, left + 2, top + LABEL_HEIGHT / 2, width);
    context.fillStyle = "#000000";
    context.fillRect(left, top + LABEL_HEIGHT, width, height);
    if (!image) return;
    const drawn = { width: image.width * scale, height: image.height * scale };
    context.drawImage(
      image,
      left + (width - drawn.width) / 2, top + LABEL_HEIGHT + (height - drawn.height) / 2,
      drawn.width, drawn.height,
    );
  });
  return sheet.toDataURL("image/png");
}
