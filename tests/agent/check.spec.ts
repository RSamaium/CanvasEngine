// @vitest-environment node
import path from "node:path";
import { describe, expect, test } from "vitest";
import { catalog, checkComponents, findComponents, readComponentProps } from "../../packages/agent/src/node/check";
import { resolveComponent } from "../../packages/agent/src/vite";

const root = path.join(__dirname, "fixture");
const check = (file: string) => checkComponents(root, [path.join(root, file)], ["__VERSION__"]);

// The first check loads the libraries of TypeScript, which is slow on a busy machine
describe("checkComponents", { timeout: 30_000 }, () => {
  test("a correct component has no issue", () => {
    expect(check("src/game.ce")).toEqual([]);
    expect(check("src/hero.ce")).toEqual([]);
  });

  test("finds each mistake, with its line", () => {
    const issues = check("src/wrong.ce").map(({ severity, line, message }) => `${severity} ${line} ${message}`);
    expect(issues).toEqual([
      'warning 8 "canvasengine" does not export "animatedSignl". Did you mean "animatedSignal"?',
      'error 10 The import "./lost.ce" does not exist.',
      'warning 2 <Rect> does not know the prop "widht". Did you mean "width"?',
      'warning 3 <Hero> does not declare the prop "lable". Did you mean "label"?',
      'error 3 <Hero> needs the prop "label".',
      "error 2 Cannot find name 'colour'. Did you mean 'color'?",
    ]);
  });

  test("knows the presets", () => {
    const issues = check("src/wrong-presets.ce").map(({ severity, line, message }) => `${severity} ${line} ${message}`);
    expect(issues).toEqual([
      'warning 7 "@canvasengine/presets" does not export "createFogController". Did you mean "createFogOfWarController"?',
      'warning 2 <Weather> does not know the prop "efect". Did you mean "effect"?',
      'warning 3 <Particle> does not know the prop "nam". Did you mean "name"?',
    ]);
  });

  test("the catalog has the props of the presets without types", () => {
    const { Weather, Particle, TiledMap } = catalog.presets.components;
    // From a function that prepares the props, from the defaults, from the component that receives the rest
    expect(Object.keys(Weather)).toEqual(expect.arrayContaining(["preset", "effect", "windDirection"]));
    expect(Object.keys(Particle)).toEqual(expect.arrayContaining(["emit", "name", "autostart"]));
    expect(Object.keys(TiledMap)).toEqual(expect.arrayContaining(["map", "basePath", "objectLayer"]));
  });

  test("reports a syntax error with its place", () => {
    const [issue] = check("src/syntax.ce");
    expect(issue.severity).toBe("error");
    expect(issue.message).toContain("line 2, column 9");
  });

  test("the samples have no false positive", () => {
    const samples = path.join(__dirname, "../../sample");
    const messages = checkComponents(samples, findComponents(samples)).map(({ file, message }) => `${file}: ${message}`);
    // This sample really forgets the import
    expect(messages).toEqual(["src/focus-navigation.ce: Cannot find name 'FocusContainer'."]);
  });
});

test("readComponentProps reads the schema and the events", () => {
  const source = `<Text text={label} click={() => emit.select()} />
<script>
  const { label } = defineProps({ label: { type: String, required: true }, size: { default: 5 }, on: Boolean });
  const emit = defineEmits();
</script>`;
  expect(readComponentProps(source, "a.ce")).toEqual({
    props: { label: { type: "String", required: true }, size: { default: "5" }, on: { type: "Boolean" } },
    emits: ["select"],
  });
  expect(readComponentProps("<Text />", "a.ce")).toBeNull();
});

test("resolveComponent stays in the project", () => {
  expect(resolveComponent(root, "src/hero.ce")).toBe("/src/hero.ce");
  expect(resolveComponent(root, "/src/hero.ce")).toBe("/src/hero.ce");
  expect(() => resolveComponent(root, "../../../sample/src/box.ce")).toThrow("not a .ce file of the project");
  expect(() => resolveComponent(root, "vite.config.ts")).toThrow("not a .ce file of the project");
  expect(() => resolveComponent(root, "src/none.ce")).toThrow("does not exist");
});
