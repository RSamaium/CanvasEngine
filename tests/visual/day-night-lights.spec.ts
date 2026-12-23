import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

/** The sources, as the development server of the sample serves them. */
const PACKAGES = `/@fs${path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../packages")}`;
const SCREEN = { width: 640, height: 360 };

/** Mounts a dark ground of 300 x 200 with one lamp in its middle, in the element that `parent` returns. */
async function mountLamp(page: Page, parent: string) {
  await page.setViewportSize(SCREEN);
  await page.route("**/day-night-lights.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><style>body{margin:0;overflow:hidden;background:#000}#root{width:${SCREEN.width}px;height:${SCREEN.height}px}</style><div id="root"></div>
<script type="module">
  import { Canvas, Container, Graphics, Viewport, bootstrapCanvas, h } from "${PACKAGES}/core/src/index.ts";
  import { DayNightCycle } from "${PACKAGES}/presets/src/index.ts";
  const ground = () => h(Graphics, { draw: (g) => g.rect(0, 0, 300, 200).fill("#808080") });
  const night = () => h(DayNightCycle, { time: 1, vignette: 0, lights: [{ x: 150, y: 100, radius: 40, flicker: 0 }] });
  await bootstrapCanvas(document.getElementById("root"), () =>
    h(Canvas, { width: ${SCREEN.width}, height: ${SCREEN.height}, background: "#000000" }, ${parent}));
  window.ready = true;
</script>`,
    }),
  );
  await page.goto("/day-night-lights.html");
  await page.waitForFunction(() => (window as any).ready === true);
}

/** The middle of the brightest pixels of the screen. */
async function brightest(page: Page) {
  await page.waitForTimeout(300);
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    let best = 0;
    for (let i = 0; i < pixels.length; i += 4) best = Math.max(best, pixels[i]);
    let x = 0, y = 0, count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] < best - 4) continue;
      x += (i / 4) % image.width;
      y += Math.floor(i / 4 / image.width);
      count++;
    }
    return { x: x / count, y: y / count, best };
  }, png);
}

test("a lamp stays on its place when the map is smaller than the screen", async ({ page }) => {
  await mountLamp(page, "h(Viewport, { worldWidth: 300, worldHeight: 200, clamp: false }, ground(), night())");
  const expected = await page.evaluate(() => {
    const stack = [(globalThis as any).__PIXI_STAGE__];
    while (stack.length) {
      const current = stack.pop();
      if (current?.getVisibleBounds) {
        current.setZoom(0.8);
        current.moveCenter(150, 100);
        const { x, y } = current.toScreen(150, 100);
        return { x, y };
      }
      stack.push(...(current?.children ?? []));
    }
    throw new Error("no viewport");
  });

  const lamp = await brightest(page);
  expect(lamp.best).toBeGreaterThan(100);
  expect(Math.abs(lamp.x - expected.x)).toBeLessThan(3);
  expect(Math.abs(lamp.y - expected.y)).toBeLessThan(3);
});

test("without a Viewport, a lamp follows its container", async ({ page }) => {
  await mountLamp(page, "h(Container, { x: 200, y: 90 }, ground(), night())");
  const lamp = await brightest(page);
  expect(lamp.best).toBeGreaterThan(100);
  expect(Math.abs(lamp.x - 350)).toBeLessThan(3);
  expect(Math.abs(lamp.y - 190)).toBeLessThan(3);
});
