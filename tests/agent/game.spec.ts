// @vitest-environment node
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { findBrowser } from "../../packages/agent/src/node/chrome";

const root = path.join(__dirname, "fixture");
const dist = path.join(__dirname, "../../packages/agent/dist/vitest.js");
// The page script exists only once the package is built
const canRun = existsSync(dist) && Boolean(findBrowser());

describe.skipIf(!canRun)("a game in a real browser", { timeout: 60_000 }, () => {
  let run: typeof import("../../packages/agent/src/vitest").run;
  let game: Awaited<ReturnType<typeof run>>;
  const start = async (target?: string, options = {}) => {
    await game?.close();
    return (game = await run(target, { root, ...options }));
  };

  beforeAll(async () => {
    ({ run } = await import(/* @vite-ignore */ dist));
  });
  afterAll(() => game?.close());

  test("plays with the keyboard, the mouse and the time", async () => {
    await start();
    const before = await game.get("#hero");
    expect(before).toMatchObject({ x: 100, y: 300, visible: true, onScreen: true });

    // Nothing moves on its own
    expect((await game.get("#clock")).text).toBe("0 s");
    await game.step(120);
    expect((await game.get("#clock")).text).toBe("2 s");

    const { changed } = await game.press("right", { frames: 60 });
    expect(changed).toContain('#score: text "Score 0" -> "Score 1"');
    expect((await game.get("#coin")).visible).toBe(false);
    expect((await game.state()).score).toBe(1);

    expect(await game.getAll("#enemy")).toEqual([]);
    expect(await game.click("#play")).toMatchObject({ hit: "#play", changed: expect.arrayContaining(["#enemy: added"]) });
    expect(await game.errors()).toEqual([]);
  });

  test("says when a player could not do the action", async () => {
    await start();
    expect((await game.click("#covered")).warning).toBe("#covered did not receive the pointer: #cover is in front of it.");
    expect((await game.click("#decoration")).warning).toContain("does not react to the pointer");
    await expect(game.click("#nothing")).rejects.toThrow("Ids in the scene: #hero");
    await game.press("right", { frames: 60 });
    await expect(game.click("#coin")).rejects.toThrow("#coin is hidden");
    await expect(game.get("Rect")).rejects.toThrow();
  });

  test("drags, and uses the HTML of the game", async () => {
    await start();
    const { x } = await game.get("#box");
    await game.drag("#box", { x: 525, y: 475 });
    expect((await game.get("#box")).x - x).toBeCloseTo(400, 0);

    await game.type("Bob", "css=.name");
    expect((await game.state()).name).toBe("Bob");
    await game.click("css=.ok");
    expect(await game.getAll("#enemy")).toHaveLength(1);
  });

  test("the same steps give the same game", async () => {
    const play = async () => {
      await start();
      await game.press("right", { frames: 37 });
      await game.step(200);
      return { hero: (await game.get("#hero")).x, dice: (await game.get("#dice")).text, clock: (await game.get("#clock")).text };
    };
    const first = await play();
    expect(await play()).toEqual(first);
    await start("/", { seed: 2 });
    expect((await game.get("#dice")).text).not.toBe(first.dice);
  });

  test("reports errors and impossible values", async () => {
    await start();
    expect((await game.press("space") as any).errors[0].message).toContain("The jump is broken");
    expect((await game.press("n") as any).problems).toEqual(["#hero: INVALID x=NaN"]);
    expect((await game.press("m") as any).problems).toContain("#box: INVALID width=NaN");
    await expect(game.setState({ isRich: true })).rejects.toThrow("not a writable signal");
    await game.setState({ score: 50 });
    expect(await game.state()).toMatchObject({ score: 50, isRich: true });
  });

  test("shows a component alone, with props that change", async () => {
    await start("src/hero.ce", { props: { label: "Alice", size: 80 } });
    expect((await game.get("#label")).text).toBe("Alice");
    await game.setProps({ label: "Bob", size: 20 });
    expect((await game.get("#label")).text).toBe("Bob");
    expect((await game.get("#body")).box.width).toBe(20);
    expect((await game.screenshot("#body")).length).toBeGreaterThan(50);
  });

  test("starts at the same moment however long the loading takes", async () => {
    await start("/?slow=1500");
    expect((await game.get("#clock")).text).toBe("0 s");
    expect(Number((await game.get("#age")).text)).toBeLessThan(200);
  });

  test("starts a game that waits for a timer before its canvas", async () => {
    await start("/?timer=300");
    expect((await game.get("#clock")).text).toBe("0 s");
  });

  test("explains why a game does not start", async () => {
    await expect(start("src/syntax.ce")).rejects.toThrow("Unclosed expression for attribute 'width'");
    await expect(start("src/hero.ce")).rejects.toThrow("Missing required prop: label");
    await expect(start("../secret.ce")).rejects.toThrow("not a .ce file of the project");
  });

  test("a slow game is not taken for an infinite loop", async () => {
    await start("src/slow.ce", { timeout: 4000 });
    await expect(game.step(1000)).rejects.toThrow(/The game is slow: only \d+ of 1000 frames were played in 3 s/);
    // It is still there
    const { x } = await game.get("#ball");
    expect(x).toBeGreaterThan(1);
    await game.step(5);
    expect((await game.get("#ball")).x).toBe(x + 5);
  });

  test("gets out of an infinite loop", async () => {
    await start("/", { timeout: 3000 });
    await expect(game.press("h")).rejects.toThrow("look for an infinite loop");
    await expect(game.step()).rejects.toThrow("No game is running");
  });
});
