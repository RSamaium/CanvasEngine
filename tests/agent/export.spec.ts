import { describe, expect, test } from "vitest";
import { writeTest, type PlayedStep } from "../../packages/agent/src/node/export";

const act = (args: any, result = {}): PlayedStep => ({ tool: "act", args, result });
const step = (args: any, result = {}): PlayedStep => ({ tool: "step", args, result });

/** The lines of the test between `run` and what it verifies. */
const linesOf = (steps: PlayedStep[]) => {
  const { code, notes } = writeTest({ run: {}, steps }, { name: "a game", expect: ["state.score == 1"] });
  const [, played] = /run\("\/"\)\n([^]*?)\n\n/.exec(code)!;
  return { lines: played.split("\n").map((line) => line.replace("  await game.", "")), notes };
};

describe("writeTest", () => {
  test("writes a whole test", () => {
    const { code, notes } = writeTest({
      run: { component: "src/hero.ce", props: { label: 'The "best"', "max-hp": 3, tags: ["a", null] }, seed: 4 },
      steps: [act({ action: "press", key: "right", frames: 30 })],
    }, { name: "the hero's jump", expect: ["#hero.x > 100", "#message.text == \"Won\""], width: 1000 });
    expect(notes).toEqual([]);
    expect(code).toBe(`// @vitest-environment node
import { afterEach, expect, test } from "vitest"
import { run, type Game } from "@canvasengine/agent/vitest"

let game: Game
afterEach(() => game?.close())

test("the hero's jump", async () => {
  game = await run("src/hero.ce", { props: { label: "The \\"best\\"", "max-hp": 3, tags: ["a", null] }, seed: 4, width: 1000 })
  await game.press("right", { frames: 30 })

  await game.expect("#hero.x > 100")
  await game.expect("#message.text == \\"Won\\"")
  expect(await game.errors()).toEqual([])
}, 60_000)
`);
  });

  test("starts a page as it was started", () => {
    const first = (run: any, size = {}) => writeTest({ run, steps: [] }, { name: "a", expect: [], ...size }).code.match(/game = await (.+)/)![1];
    expect(first({})).toBe('run("/")');
    expect(first({ page: "/?level=2", touch: true })).toBe('run("/?level=2", { touch: true })');
    expect(first({}, { gpu: true })).toBe('run("/", { gpu: true })');
    expect(first({ component: "src/a.ce", props: {} }, { height: 500 })).toBe('run("src/a.ce", { props: {}, height: 500 })');
  });

  test.each([
    [{ action: "press", key: "a" }, 'press("a")'],
    [{ action: "key_down", key: "gamepad_a" }, 'keyDown("gamepad_a")'],
    [{ action: "key_up", key: "gamepad_a" }, 'keyUp("gamepad_a")'],
    [{ action: "stick", x: 1, y: 0 }, "stick({ x: 1, y: 0 })"],
    [{ action: "stick", x: 1, y: 0, side: "right", frames: 5 }, 'stick({ x: 1, y: 0 }, { side: "right", frames: 5 })'],
    [{ action: "click", target: "#play" }, 'click("#play")'],
    [{ action: "click", x: 10, y: 20, button: "right" }, 'click({ x: 10, y: 20 }, { button: "right" })'],
    [{ action: "hover", target: "#play" }, 'hover("#play")'],
    [{ action: "drag", target: "#box", to: "#bag" }, 'drag("#box", "#bag")'],
    [{ action: "drag", x: 1, y: 2, toX: 3, toY: 4, frames: 20 }, "drag({ x: 1, y: 2 }, { x: 3, y: 4 }, { frames: 20 })"],
    [{ action: "wheel", target: "#map", deltaY: -100 }, 'wheel("#map", -100)'],
    [{ action: "type", text: "Bob" }, 'type("Bob")'],
    [{ action: "type", text: "", target: "css=input" }, 'type("", "css=input")'],
    [{ action: "tap", target: "#attack", frames: 2 }, 'tap("#attack", { frames: 2 })'],
    [{ action: "pinch", target: "#map", scale: 2 }, 'pinch("#map", 2)'],
    [{ action: "touch_down", target: "#joystick", finger: 2 }, 'touchDown("#joystick", { finger: 2 })'],
    [{ action: "touch_move", toX: 5, toY: 6 }, "touchMove({ x: 5, y: 6 })"],
    [{ action: "touch_up" }, "touchUp()"],
  ])("writes %j", (args, line) => {
    expect(linesOf([act(args)])).toEqual({ lines: [line], notes: [] });
  });

  test("writes the changes of the state and of the props", () => {
    expect(linesOf([
      { tool: "state", args: { set: { lives: 1 } }, result: {} },
      { tool: "set_props", args: { props: { label: "Bob" } }, result: {} },
      { tool: "set_props", args: { props: {} }, result: {} },
    ]).lines).toEqual(["setState({ lives: 1 })", 'setProps({ label: "Bob" })', "setProps({})"]);
  });

  test("groups the frames played without any action", () => {
    expect(linesOf([
      step({}), step({ frames: 30 }), { tool: "film", args: { shots: 3 }, result: {} }, { tool: "film", args: { frames: 9 }, result: {} },
      act({ action: "key_down", key: "right" }),
      step({ frames: 500 }), step({ frames: 200 }), step({ frames: 3000 }),
    ]).lines).toEqual(["step(100)", 'keyDown("right")', "step(500)", "step(200)", "step(3000)"]);
  });

  test("waits for what was reached, and plays the same frames for the rest", () => {
    const { lines, notes } = linesOf([
      step({ until: "#boss gone" }, { reached: true, played: 40 }),
      step({ until: "#coin gone", frames: 90 }, { reached: true, played: 0 }),
      step({ until: "state.score > 3", frames: 100 }, { reached: false, played: 100 }),
    ]);
    expect(lines).toEqual(['stepUntil("#boss gone")', 'stepUntil("#coin gone", { frames: 90 })', "step(100)"]);
    expect(notes).toEqual([expect.stringContaining('"state.score > 3" was not reached')]);
  });

  test("counts only the frames that a slow game played", () => {
    const { lines, notes } = linesOf([
      step({ frames: 600 }, { framesLeft: 200 }),
      act({ action: "press", key: "right", frames: 60 }, { framesLeft: 20 }),
      act({ action: "drag", target: "#a", to: "#b" }, { framesLeft: 4 }),
    ]);
    expect(lines).toEqual(["step(400)", 'press("right", { frames: 40 })', 'drag("#a", "#b", { frames: 6 })']);
    expect(notes).toEqual([expect.stringContaining("The game was slow")]);
  });

  test("warns about the names given by the agent", () => {
    expect(linesOf([act({ action: "click", target: "e12" }), act({ action: "drag", target: "#a", to: "e12" })]).notes)
      .toEqual([expect.stringContaining('"e12" is a name given by the agent')]);
  });
});
