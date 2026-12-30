import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import canvasengine from "../index";

describe("build of a library", () => {
  let root: string;
  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "ce-library-"));
    fs.writeFileSync(path.join(root, "panel.ce"), "<Container><Text text={label} /></Container>\n<script>\nconst label = 'Hello'\n</script>");
    fs.writeFileSync(path.join(root, "index.js"), "export { default as Panel } from './panel.ce'; export const version = 1;");
  });
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = (options: any) =>
    build({ root, configFile: false, logLevel: "silent", plugins: [canvasengine()], build: { write: false, minify: false, ...options } }) as Promise<any>;
  const external = ["canvasengine"];
  const input = "index.js";

  test.each([
    ["one file", { lib: { entry: input, formats: ["es"] }, rollupOptions: { external } }],
    ["one file for each module", { lib: { entry: input, formats: ["es"] }, rollupOptions: { external, output: { preserveModules: true } } }],
    ["with rolldownOptions", { lib: { entry: input, formats: ["es", "cjs"] }, rolldownOptions: { external } }],
    ["an entry which keeps its exports", { rollupOptions: { input: "ROOT", preserveEntrySignatures: "strict", external } }],
  ])("%s", async (_name, options: any) => {
    if (options.rollupOptions?.input) options = { rollupOptions: { ...options.rollupOptions, input: path.join(root, input) } };
    else options = { ...options, lib: { ...options.lib, entry: path.join(root, input), fileName: "index" } };
    const result = [await run(options)].flat();
    for (const { output } of result) {
      const entry = output.find((file: any) => file.isEntry);
      expect([...entry.exports].sort()).toEqual(["Panel", "version"]);
    }
  });
});
