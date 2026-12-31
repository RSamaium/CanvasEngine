import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

/** The sources, as the development server of the sample serves them. */
const PACKAGES = `/@fs${path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../packages")}`;

const SCREEN = { width: 640, height: 360 };

/** Mounts a Weather, or another component of the presets, in a Viewport, alone on the page. */
async function mountWeather(page: Page, props: Record<string, unknown>, component = "Weather") {
  await page.setViewportSize(SCREEN);
  await page.route("**/weather-viewport.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><style>body{margin:0;overflow:hidden}#root{width:${SCREEN.width}px;height:${SCREEN.height}px}</style><div id="root"></div>
<script type="module">
  import { Canvas, Container, Viewport, bootstrapCanvas, h } from "${PACKAGES}/core/src/index.ts";
  import { ${component} as Shown } from "${PACKAGES}/presets/src/index.ts";
  // the wind does not blow: only the camera can move the pattern
  Math.random = () => 0.5;
  const frame = window.requestAnimationFrame.bind(window);
  performance.now = () => 1000;
  window.requestAnimationFrame = (run) => frame(() => run(1000));
  const props = ${JSON.stringify(props)};
  await bootstrapCanvas(document.getElementById("root"), () =>
    h(Canvas, { width: ${SCREEN.width}, height: ${SCREEN.height}, background: "#8090a0" },
      h(Viewport, { worldWidth: 4000, worldHeight: 4000, clamp: false }, h(Shown, props))));
  window.ready = true;
</script>`,
    }),
  );
  await page.goto("/weather-viewport.html");
  await page.waitForFunction(() => (window as any).ready === true);
}

/** The picture of the world around `center`, one value for each cell of 16 world pixels. */
async function look(page: Page, center: { x: number; y: number }, zoom: number, shift = 0) {
  await page.evaluate(
    ({ zoom, shift, center }) => {
      const stack = [(globalThis as any).__PIXI_STAGE__];
      while (stack.length) {
        const current = stack.pop();
        if (current?.getVisibleBounds) {
          current.setZoom(zoom);
          current.moveCenter(center.x + shift, center.y);
          return;
        }
        stack.push(...(current?.children ?? []));
      }
      throw new Error("no viewport");
    },
    { zoom, shift, center },
  );
  // a slow machine may not have drawn the new view after a fixed time
  await page.evaluate(async () => {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
  });
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, zoom, shift }) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const cells: number[] = [];
      for (let y = -80; y < 80; y += 16) {
        for (let x = -144; x < 144; x += 16) {
          const size = 16 * zoom;
          const left = image.width / 2 + (x - shift) * zoom;
          const top = image.height / 2 + y * zoom;
          const { data } = context.getImageData(left, top, size, size);
          let sum = 0;
          for (let i = 0; i < data.length; i += 4) sum += data[i];
          cells.push(sum / (data.length / 4));
        }
      }
      return cells;
    },
    { png, zoom, shift },
  );
}

const spread = (cells: number[]) => Math.max(...cells) - Math.min(...cells);
const difference = (a: number[], b: number[]) =>
  a.reduce((sum, value, index) => sum + Math.abs(value - b[index]), 0) / a.length;

for (const { preset, center } of [
  { preset: "rpgHeavyFog", center: { x: 1320, y: 1180 } },
  { preset: "naturalClouds", center: { x: 1100, y: 900 } },
  { preset: "blizzardSnow", center: { x: 1320, y: 1180 } },
]) {
  test(`${preset} stays on the ground when the camera zooms and moves`, async ({ page }) => {
    // drawn without a graphics card in the CI
    test.slow();
    await mountWeather(page, { preset });
    const start = await look(page, center, 1);
    const pattern = spread(start);
    expect(pattern).toBeGreaterThan(5);

    // the same place, seen from another height, then from aside
    expect(difference(start, await look(page, center, 0.5))).toBeLessThan(pattern * 0.05);
    expect(difference(start, await look(page, center, 0.8, 120))).toBeLessThan(pattern * 0.05);
  });
}

for (const [name, levels] of [
  ["snow", { snow: 0.5 }],
  ["puddles", { wetness: 1 }],
] as const) {
  test(`the ${name} of WeatherGround stay on the ground when the camera zooms and moves`, async ({ page }) => {
    test.slow();
    const center = { x: 1320, y: 1180 };
    await mountWeather(page, levels, "WeatherGround");
    const start = await look(page, center, 1);
    const pattern = spread(start);
    expect(pattern).toBeGreaterThan(20);
    expect(difference(start, await look(page, center, 0.5))).toBeLessThan(pattern * 0.05);
    expect(difference(start, await look(page, center, 0.8, 120))).toBeLessThan(pattern * 0.05);
  });
}
