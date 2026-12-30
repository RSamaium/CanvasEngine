import { describe, expect, test } from "vitest";
import canvasengine from "../index";
import { componentsByName } from "../src/by-name";

const from = 'from "canvasengine";';

describe("components created by their name", () => {
  test.each([
    ["a name of CanvasEngine", `import { createComponent } ${from} createComponent("Viewport");`],
    ["a name which is not known", `import { createComponent } ${from} export const make = (name) => createComponent(name);`],
    ["another name of the function", `import { createComponent as c } ${from} c("Viewport");`],
    ["minified", `import{createComponent as e}from"canvasengine";e("Viewport");`],
    ["a namespace", `import * as CE ${from} CE.createComponent("Viewport");`],
    ["given to another function", `import { createComponent } ${from} use(createComponent);`],
    ["a constant", `import { createComponent } ${from} const tag = "Viewport"; createComponent(tag);`],
    ["a variable", `import { createComponent, registerComponent } ${from} registerComponent("Mine", X); let tag = "Mine"; tag = other; createComponent(tag);`],
    ["in an object", `import { createComponent } ${from} use({ createComponent });`],
    ["exported again", `export { createComponent } ${from}`],
    ["exported after an import", `import { createComponent } ${from} export { createComponent };`],
    ["import()", `const { createComponent } = await import("canvasengine"); createComponent("Viewport");`],
  ])("keeps the components: %s", (_case, code) => {
    expect(componentsByName(code)).toEqual({ core: true, presets: false });
  });

  test.each([
    ["no name", `import { h, Sprite } ${from} h(Sprite);`],
    ["its own component", `import { createComponent, registerComponent } ${from} registerComponent("Mine", X); export const Mine = (p) => createComponent("Mine", p);`],
    ["the function of another library", `import { createComponent } from "@angular/core"; import { h } ${from} createComponent("a");`],
    ["minified, with other variables of the same name", `import{createComponent as u,registerComponent as p}from"canvasengine";p("Mine",X);const M=e=>u("Mine",e);function f(u){return u.x+u("Viewport")}for(let u of l)g({u});class A{u=1;m(){return{u:1}}}`],
    ["its own component, named by a constant", `import { createComponent, registerComponent } ${from} registerComponent("Mine", X); const tag = "Mine"; createComponent(tag);`],
    ["a method", `import { h } ${from} view.createComponent("a");`],
    ["a method with an unused import", `import { createComponent } ${from} view.createComponent(name);`],
    ["a comment", `import { h } ${from} // createComponent("Viewport")`],
  ])("adds nothing: %s", (_case, code) => {
    expect(componentsByName(code)).toEqual({ core: false, presets: false });
  });

  test.each([
    ["the presets are only imported", `import "@canvasengine/presets";`, false],
    ["a component of the presets", `import { createComponent } ${from} createComponent("RainTextureLayer");`, false],
    ["names in a list, as RPGJS does", `import { createComponent } ${from} for (const tag of ["RainTextureLayer"]) createComponent(tag);`, false],
    ["with a name which is not known", `import { createComponent } ${from} const all = ["RainTextureLayer"]; all.forEach((name) => createComponent(name));`, true],
  ])("keeps the presets: %s", (_case, code, core) => {
    expect(componentsByName(code)).toEqual({ core, presets: true });
  });

  test("the plugin only changes a production build", () => {
    const code = `import { createComponent } ${from} createComponent("Viewport");`;
    const run = (command: string, id: string, source = code) => {
      const plugin: any = canvasengine();
      plugin.configResolved({ command, isProduction: command === "build", server: {} });
      return plugin.transform(source, id);
    };
    expect(run("serve", "/game/main.ts")).toBeNull();
    expect(run("build", "/game/style.css")).toBeNull();
    expect(run("build", "/game/main.ts", "export {}")).toBeNull();
    expect(run("build", "/game/main.ts").code).toContain("__ceRegisterAll()");
    const template = `<Canvas />\n<script>\n${code}\n</script>`;
    expect(run("build", "/game/Game.ce", template).code).toContain("__ceRegisterAll()");
    expect(run("build", "/game/Game.ce", "<Canvas />").code).not.toContain("__ceRegisterAll");
  });
});
