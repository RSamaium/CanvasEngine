import { describe, expect, test } from "vitest";
import { signal } from "canvasengine";
import { Condition } from "../../packages/agent/src/driver/condition";
import { Inspector } from "../../packages/agent/src/driver/inspect";

const element = (tag: string, id: string | undefined, values: any = {}): any => ({
  x: 0, y: 0, rotation: 0, alpha: 1, visible: true, scale: { x: 1, y: 1 },
  getElement: () => ({ tag, props: { id } }),
  getBounds: () => ({ x: 0, y: 0, width: 10, height: 10 }),
  ...values,
});

const hero = element("Sprite", "hero", { x: 100, scale: { x: 2, y: 1 } });
const score = element("Text", "score", { text: "Score 3" });
const stage = { children: [hero, score, element("Rect", undefined), element("Rect", undefined)] };
const inspector = new Inspector(() => ({ stage, screen: { width: 800, height: 600 } }));
const lives = signal(3);
const state = { lives, player: signal({ hp: 10 }), enemies: () => 2, "my.name": signal("Bob") };
const condition = (text: string) => new Condition(text, inspector, state);

describe("Condition", () => {
  test.each([
    ["state.lives > 2", true], ["state.lives>=4", false], ["state.lives != 3", false], ["state.lives = 3", true],
    ["state.player.hp == 10", true], ['state.player == {"hp":10}', true], ['state.player != {"hp": 9}', true], ["state.player == null", false], ["state.enemies < 3", true], ["state.my.name == Bob", true],
    ["#hero.x >= 100", true], ["#hero.x < 100", false], ["#hero.scale.x == 2", true], ["Sprite#hero.width == 10", true],
    ["#hero.visible == true", true], ["#hero.visible == false", false],
    ["#score.text == Score 3", true], ['#score.text == "Score 3"', true], ["#score.text == 'Score 4'", false],
    ["#hero exists", true], ["#boss exists", false], ["text=score exists", true], ["#boss.x > 0", false],
    ["Rect[1].x == 0", true],
  ])("%s is %s", (text, expected) => {
    expect(condition(text).isMet()).toBe(expected);
  });

  test("follows what changes and what goes", () => {
    const changes = condition("state.lives changes");
    const gone = condition("#score gone");
    expect([changes.isMet(), gone.isMet()]).toEqual([false, false]);
    lives.set(2);
    stage.children = stage.children.filter((child) => child !== score);
    expect([changes.isMet(), gone.isMet()]).toEqual([true, true]);
    lives.set(3);
    stage.children.push(score);
  });

  test("knows that an element is gone when it was met before", () => {
    expect(() => condition("Text#ghost gone")).toThrow('No element matches "Text#ghost"');
    const ghost = element("Text", "ghost");
    stage.children.push(ghost);
    const ref = inspector.ref(ghost);
    stage.children.pop();
    for (const name of ["#ghost", "Text#ghost", "#ghost[0]", ref]) expect(condition(`${name} gone`).isMet(), name).toBe(true);
    expect(() => condition("Rect#ghost gone")).toThrow("No element matches");
    expect(() => condition("e999 gone")).toThrow("No element matches");
  });

  test("waits when a shared function fails, as before a game has started", () => {
    let player: { hp: number } | undefined;
    const hp = new Condition("state.hp > 3", inspector, { hp: () => player!.hp });
    expect(hp.isMet()).toBe(false);
    expect(hp.explain()).toContain("[Error: ");
    player = { hp: 10 };
    expect(hp.isMet()).toBe(true);
  });

  test("explains why it is not met", () => {
    expect(condition("state.lives > 5").explain()).toBe('"state.lives > 5" was not reached: it is 3.');
    expect(condition("state.live > 5").explain()).toContain('the game does not expose "live". Exposed: lives, player');
    expect(condition("#boss.x > 5").explain()).toContain('No element matches "#boss". Ids in the scene: #hero, #score');
    expect(condition("#boss exists").explain()).toContain("Ids in the scene");
    expect(condition("#hero gone").explain()).toContain("it is still in the scene");
  });

  test("refuses what it cannot follow", () => {
    expect(() => condition("the hero jumps")).toThrow("Unknown condition");
    expect(() => condition("#hero.speed > 3")).toThrow("Unknown condition");
    expect(() => condition("#hero.x > far")).toThrow("compares with a number");
    expect(() => condition("#hero changes")).toThrow("is not a value that can change");
    expect(() => condition("#boss gone")).toThrow('No element matches "#boss"');
    expect(() => condition("Rect.x > 3").isMet()).toThrow("matches 2 elements");
  });
});
