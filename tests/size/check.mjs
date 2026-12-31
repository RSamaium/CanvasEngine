// Starts each built game in Chromium, and compares the JavaScript it downloads to the limits of `limits.json`.
// `pnpm test:size` after `pnpm build`. `--update` writes new limits.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { chromium } from "@playwright/test";
import { buildGame, games } from "./build.mjs";

const limitsFile = new URL("./limits.json", import.meta.url);
const limits = fs.existsSync(limitsFile) ? JSON.parse(fs.readFileSync(limitsFile, "utf8")) : {};
const update = process.argv.includes("--update");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
let failed = false;

const folders = await Promise.all(games.map(buildGame));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--use-gl=angle", "--use-angle=swiftshader"] });
for (const [index, game] of games.entries()) {
  const downloaded = [];
  const server = http.createServer((request, response) => {
    const file = path.join(folders[index], request.url === "/" ? "index.html" : request.url.split("?")[0]);
    if (!fs.existsSync(file)) return response.writeHead(404).end();
    const content = fs.readFileSync(file);
    if (file.endsWith(".js")) downloaded.push({ name: path.basename(file), size: zlib.gzipSync(content, { level: 9 }).length });
    response.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(content);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && !/404/.test(message.text()) && errors.push(message.text()));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.started, null, { timeout: 10000 }).catch(() => errors.push("the game did not start"));
  await page.evaluate(() => window.started).catch((error) => errors.push(error.message));
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(folders[index], "screenshot.png") });
  await page.close();
  server.close();

  const total = Math.round(downloaded.reduce((sum, { size }) => sum + size, 0) / 100) / 10;
  if (update) limits[game] = Math.ceil(total + 3);
  const tooHeavy = !update && !(total <= limits[game]);
  failed ||= tooHeavy || errors.length > 0;
  console.log(`${tooHeavy || errors.length ? "✗" : "✓"} ${game}: ${total} kB downloaded (gzip), limit ${limits[game]} kB, ${downloaded.length} files`);
  if (process.argv.includes("--files")) downloaded.sort((a, b) => b.size - a.size).forEach(({ name, size }) => console.log(`    ${(size / 1000).toFixed(1).padStart(6)} ${name}`));
  errors.forEach((error) => console.log(`    error: ${error}`));
}
await browser.close();
if (update && !failed) fs.writeFileSync(limitsFile, `${JSON.stringify(limits, null, 2)}\n`);
process.exit(failed ? 1 : 0);
