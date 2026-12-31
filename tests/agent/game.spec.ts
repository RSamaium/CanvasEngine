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

  /** What the scene of the inputs was told by an action. */
  const told = async (action: () => Promise<unknown>) => {
    await game.setState({ events: [] });
    await action();
    return events();
  };

  test("uses the right button of the mouse", async () => {
    await start("src/inputs.ce");
    expect(await told(() => game.click("#target", { button: "right" }))).toEqual(expect.arrayContaining(["rightdown", "rightclick"]));
    expect(await told(() => game.click("#target"))).toEqual(["click"]);
    expect(await told(() => game.click("css=.attack", { button: "right" }))).toEqual(["menu"]);
    expect(await told(async () => {
      await game.hover("css=.knob");
      await game.hover("#hero");
    })).toEqual(["pointerenter mouse", "pointermove mouse", "pointerleave mouse"]);
    expect(await game.errors()).toEqual([]);
  });

  test("plays with several fingers", async () => {
    await start("src/inputs.ce");
    expect(await game.getAll("#phone")).toEqual([]);
    await start("src/inputs.ce", { touch: true });
    expect(await game.getAll("#phone")).toHaveLength(1);

    expect(await told(() => game.tap("#target"))).toEqual(["touchstart 2", "tap", "click"]);
    expect(await told(() => game.tap("css=.attack"))).toEqual(["html touchstart 1", "html click"]);

    // A thumb on the joystick, another one on a button
    await game.touchDown("#joystick");
    await game.touchMove({ x: 300, y: 570 });
    expect((await game.state()).direction).toBe("right");
    expect(await told(() => game.tap("#target"))).toEqual(["touchstart 3", "tap", "click"]);
    expect(await told(async () => {
      expect((await game.tap("css=.attack")).warning).toContain("a browser sends no click to HTML");
    })).toEqual(["html touchstart 2"]);
    expect((await game.state()).direction).toBe("right");
    await expect(game.touchDown("#target")).rejects.toThrow("Finger 1 is already on the screen");
    await game.touchUp();
    expect((await game.state()).direction).toBe("none");
    await expect(game.touchUp()).rejects.toThrow("Finger 1 is not on the screen");
    await expect(game.touchMove("#target", { finger: 2 })).rejects.toThrow("Finger 2 is not on the screen");

    // The button keeps the finger that went elsewhere, and a slide is not a click
    expect(await told(async () => {
      await game.touchDown("css=.knob");
      await game.touchMove({ x: 900, y: 600 }, { frames: 1 });
      await game.touchUp();
    })).toEqual(["pointerenter touch", "pointerdown touch", "pointermove touch", "pointerleave touch"]);
    expect(await told(async () => {
      await game.touchDown("css=.attack");
      await game.touchMove({ x: 900, y: 600 });
      await game.touchUp();
    })).toEqual(["html touchstart 1"]);
    expect(await game.errors()).toEqual([]);
  });

  test("moves and zooms a map", async () => {
    await start("src/zoom.ce");
    // Only the right button moves this one
    expect((await game.drag({ x: 500, y: 500 }, { x: 400, y: 450 })).changed).toEqual([]);
    const { changed } = await game.drag({ x: 500, y: 500 }, { x: 400, y: 450 }, { button: "right" });
    expect(changed).toEqual(["#view: camera.x 0 -> 100, camera.y 0 -> 50"]);

    const zoom = async () => (await game.get("#view")).camera!.zoom;
    await game.pinch("#tree", 2);
    const near = await zoom();
    expect(near).toBeGreaterThan(1.5);
    await game.pinch("#tree", 0.5);
    expect(await zoom()).toBeLessThan(near * 0.7);
    await expect(game.pinch("#tree", 0)).rejects.toThrow("scale must be more than 0");
  });

  test("plays with a gamepad", async () => {
    await start("src/inputs.ce");
    expect((await game.state()).gamepadConnected).toBe(false);
    expect(await told(() => game.press("gamepad_a"))).toEqual(["action"]);
    expect((await game.state()).gamepadConnected).toBe(true);
    expect(await told(() => game.press("button_1"))).toEqual(["back"]);

    const x = async () => (await game.get("#hero")).x;
    await game.stick({ x: 1, y: 0 }, { frames: 30 });
    expect(await x()).toBeGreaterThanOrEqual(240);
    // Held until it is released, with a button pressed meanwhile
    await game.step(20);
    const right = await x();
    await game.stick({ x: -1, y: 0 });
    expect(await told(() => game.press("gamepad_a", { frames: 20 }))).toEqual(["action"]);
    await game.stick({ x: 0, y: 0 });
    await game.step(20);
    const left = await x();
    expect(left).toBeLessThanOrEqual(right - 100);
    await game.step(20);
    expect(await x()).toBe(left);

    await expect(game.stick({ x: 2, y: 0 })).rejects.toThrow("from -1 to 1");
    expect(await game.errors()).toEqual([]);
    await start("src/zoom.ce");
    expect((await game.press("gamepad_a")).warning).toBe("Nothing in the game reads the gamepad.");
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

  // Two filters: the first one draws in a texture before the screen
  test.each(["screen", "steps"])("a heavy drawing is not taken for an infinite loop (%s)", async (where) => {
    await start("src/heavy.ce", { props: { where }, timeout: 8000 });
    expect((await game.step(900)).framesLeft).toBeUndefined();
    expect((await game.get("#hero")).x).toBeGreaterThanOrEqual(900);
    expect((await game.screenshot()).length).toBeGreaterThan(1000);
    expect((await game.film({ frames: 300, shots: 2 })).length).toBeGreaterThan(1000);
  });

  test("tells that a game is slow because of the textures it draws", async () => {
    await start("src/heavy.ce", { props: { where: "texture" }, timeout: 8000 });
    await expect(game.step(5000)).rejects.toThrow(/The game is slow: only \d+ of 5000 frames were played in 6 s/);
    expect((await game.screenshot()).length).toBeGreaterThan(1000);
  });

  test("shows the same image as when each frame is drawn", async () => {
    const play = async (isHidden: boolean) => {
      await start("src/drawn.ce");
      await (game as any).session.inGame(`driver.hidden = ${isHidden}`);
      const before = await game.screenshot();
      await game.step(40);
      const after = await game.screenshot();
      expect(Buffer.compare(before, after)).not.toBe(0);
      return { after, film: await game.film({ frames: 6, shots: 3 }) };
    };
    const hidden = await play(true);
    const drawn = await play(false);
    expect(Buffer.compare(hidden.after, drawn.after)).toBe(0);
    expect(Buffer.compare(hidden.film, drawn.film)).toBe(0);
  });

  test("a game can take a picture of itself", async () => {
    await start("src/drawn.ce");
    await game.stepUntil("state.frame == 51");
    expect((await game.state()).pixel).toEqual([0x10, 0x20, 0x30, 255]);
    expect(await game.errors()).toEqual([]);
  });

  test("gets out of an infinite loop", async () => {
    await start("/", { timeout: 3000 });
    await expect(game.press("h")).rejects.toThrow("look for an infinite loop");
    await expect(game.step()).rejects.toThrow("No game is running");
  });
});
