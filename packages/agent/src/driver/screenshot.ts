import type { Box } from "./inspect";

/**
 * Draws the scene and returns it as a PNG data URL. HTML elements placed over
 * the canvas are not in the image.
 */
export function captureCanvas(app: any, box?: Box): string {
  // Read in the same task as the render: the browser clears the drawing buffer afterwards
  app.renderer.render(app.stage);
  const canvas: HTMLCanvasElement = app.canvas;
  if (!box) return canvas.toDataURL("image/png");

  const ratio = canvas.width / app.screen.width;
  const output = document.createElement("canvas");
  output.width = Math.max(1, Math.round(box.width * ratio));
  output.height = Math.max(1, Math.round(box.height * ratio));
  output.getContext("2d")!.drawImage(canvas, -Math.round(box.x * ratio), -Math.round(box.y * ratio));
  return output.toDataURL("image/png");
}
