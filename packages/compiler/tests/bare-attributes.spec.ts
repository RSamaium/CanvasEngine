import { describe, expect, test } from "vitest";
import { compile } from "../browser";

const template = (source: string) => /let \$this = (.*)\n/.exec(compile(source, "a.ce").code)![1];

describe("attribute without value", () => {
  test("is true when the script has no variable of this name", () => {
    expect(template(`<Rect visible width={10} />`)).toBe("h(Rect, { visible: true, width: 10 })");
    expect(template(`<Rect visible />\n<script>\nconst other = 1\n</script>`)).toBe("h(Rect, { visible: true })");
  });

  test("is the variable when there is one", () => {
    for (const declaration of [
      "const visible = false",
      "export const visible = false",
      "function visible() {}",
      "const { visible } = defineProps()",
      "const { a: [visible = 1] } = {}",
      "import { visible } from './state'",
      "import visible from './state'",
    ]) {
      expect(template(`<Rect visible />\n<script>\n${declaration}\n</script>`)).toBe("h(Rect, { visible })");
    }
  });

  test("is the variable of a loop or of an arrow function", () => {
    expect(template(`@for (visible of list) { <Rect visible /> }\n<script>\nconst list = []\n</script>`)).toContain("{ visible }");
    expect(template(`@for ((item, visible) of list) { <Rect visible /> }\n<script>\nconst list = []\n</script>`)).toContain("{ visible }");
    // The variable of the loop does not exist outside of it
    expect(template(`<Container visible>@for (visible of list) { <Rect visible /> }</Container>\n<script>\nconst list = []\n</script>`)).toMatch(
      /^h\(Container, \{ visible: true \}.*\{ visible \}/,
    );
  });

  test("a function which does not exist stays an error", () => {
    expect(template(`<Graphics draw click onBeforeDestroy />`)).toBe("h(Graphics, { draw, click, onBeforeDestroy })");
  });

  test("a helper of the engine used by the script is not taken for the attribute of a loop", () => {
    // `loop` is imported by the compiler for the @for: the script did not ask for it
    expect(template(`<Container>@for (item of list) { <Rect loop /> }</Container>\n<script>\nconst list = []\n</script>`)).toContain("{ loop: true }");
  });

  test("works on HTML tags", () => {
    expect(template(`<DOMContainer><input disabled type="text" /></DOMContainer>`)).toContain("disabled: true");
  });
});
