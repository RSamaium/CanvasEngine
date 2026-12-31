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

  const events = async () => (await game.state()).events;

  test("finds the HTML of the game by its id and its text", async () => {
    await start("src/html.ce");
    const { box } = await game.get("#solo");
    expect(box).toMatchObject({ x: 100, y: 300 });
    expect(box.width).toBeGreaterThan(20);
    expect(box.height).toBeGreaterThan(10);

    expect(await game.click("#solo")).toMatchObject({ hit: "<button>", changed: expect.arrayContaining(['state.events: [] -> ["solo"]']) });
    await game.click("text=Solo");
    // The button with this text, in a panel that has several
    await game.click("text=play");
    // Its icon
    await game.click("css=.play i");
    expect(await events()).toEqual(["solo", "solo", "play", "play"]);

    await expect(game.click("text=Yes")).rejects.toThrow('"text=Yes" matches 2 HTML elements of #panel');
    await expect(game.click("text=Gone")).rejects.toThrow("#gone is hidden");
    await expect(game.film({ selector: "#solo" })).rejects.toThrow("#solo is HTML");
    const size = (png: Uint8Array) => Buffer.from(png).readUInt32BE(16);
    expect(Math.abs(size(await game.screenshot("#solo")) - box.width)).toBeLessThanOrEqual(1);
  });

  test("sends the events of the mouse to the HTML", async () => {
    await start("src/html.ce");
    await game.click("css=.mouse");
    expect(await events()).toEqual(["enter", "down", "up", "click"]);
    await game.click("css=.name");
    await game.type("Bob");
    // Elsewhere, on the canvas: the field loses the focus
    await game.click({ x: 900, y: 600 });
    await expect(game.type("Bob")).rejects.toThrow("No text field to type in");
    expect(await events()).toEqual(["enter", "down", "up", "click", "leave", "focus"]);
    // The button that receives the end of a movement is not clicked
    await game.drag({ x: 900, y: 600 }, "css=.play");
    expect(await events()).not.toContain("play");
  });

  test("warns when a player could not click on the HTML", async () => {
    await start("src/html.ce");
    expect((await game.click("css=.off")).warning).toBe("<span> is disabled: it does not react to the player.");
    expect((await game.click("#under")).warning).toBe("#under did not receive the pointer: <div> is in front of it.");
    expect((await game.click("css=.play")).warning).toBeUndefined();
    expect(await events()).toEqual(["play"]);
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

  test("starts once the elements are drawn", async () => {
    await start("src/placed.ce");
    const first = await game.screenshot("#placed");
    await new Promise((resolve) => setTimeout(resolve, 800));
    await game.step(1);
    expect(Buffer.compare(first, await game.screenshot("#placed"))).toBe(0);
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

  test("tells what happened between the start and the end", async () => {
    await start("src/moves.ce");
    await game.press("j");
    const { changed } = await game.step(60);
    expect(changed).toContain("#bullet: added then removed");
    expect(changed.find((line) => line.startsWith("#jumper"))).toMatch(/^#jumper: y [\d.]+ -> 300 \(min 200\)$/);
    expect(changed.find((line) => line.startsWith("state.lives"))).toBe("state.lives: 1 -> 3");
  });

  test("plays until something happens", async () => {
    await start("src/moves.ce");
    expect(await game.stepUntil("#enemy gone")).toMatchObject({ reached: true, changed: expect.arrayContaining(["#enemy: removed"]) });
    await game.press("j");
    const { played } = await game.stepUntil("#jumper.y <= 210");
    expect(played).toBeLessThan(20);
    expect((await game.get("#jumper")).y).toBeLessThanOrEqual(210);
    await game.stepUntil("#message.text == Landed", { frames: 60 });
    expect(await game.stepUntil("state.lives == 3")).toMatchObject({ played: 0, warning: expect.stringContaining("already true") });
    await expect(game.stepUntil("state.lives > 3", { frames: 20 })).rejects.toThrow('"state.lives > 3" was not reached: it is 3. 20 frames were played.');
    await expect(game.stepUntil("#enemi gone")).rejects.toThrow("Ids in the scene: #jumper");
  });

  test("films a movement in one image", async () => {
    await start("src/moves.ce");
    const size = (png: Uint8Array) => {
      const view = new DataView(png.buffer, png.byteOffset);
      return { width: view.getUint32(16), height: view.getUint32(20) };
    };
    const whole = await game.film({ frames: 60, shots: 6 });
    // Three columns and two rows of 1280 x 720 views, reduced
    expect(size(whole).width).toBeGreaterThan(1200);
    expect(size(whole).width).toBeLessThanOrEqual(1290);
    expect(size(whole).height).toBeLessThan(600);
    // A small element is enlarged
    expect(size(await game.film({ frames: 10, shots: 3, selector: "#lamp" })).height).toBeGreaterThan(200);
    // It goes on when the element is removed
    expect(size(await game.film({ frames: 60, shots: 4, selector: "#enemy" })).width).toBeGreaterThan(100);
    await expect(game.film({ selector: "#nothing" })).rejects.toThrow("No element matches");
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
