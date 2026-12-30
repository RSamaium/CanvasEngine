import { describe, expect, test } from "vitest";
import { describeChanges } from "../../packages/agent/src/driver/changes";

const element = (ref: string, x: number, id?: string): any => [ref, {
  label: id ? `#${id}` : `Sprite ${ref}`,
  info: { ref, id, x, y: 0, box: { x, y: 0, width: 10, height: 10 }, rotation: 0, scale: { x: 1, y: 1 }, alpha: 1, visible: true, onScreen: true },
}];
const snapshot = (elements: any[], state = {}) => ({ nodes: new Map<string, any>(elements), state });
const crowd = (x: number) => Array.from({ length: 40 }, (_, index) => element(`e${index + 10}`, x));

describe("describeChanges", () => {
  test("what matters is not hidden by a crowd", () => {
    const before = snapshot([...crowd(0), element("e1", 0, "hero"), element("e2", 0, "boss"), element("e3", 0)], { score: 0 });
    const after = snapshot([...crowd(1), element("e1", 5, "hero"), element("e4", 0, "door")], { score: 1 });
    const lines = describeChanges(before, after);
    expect(lines.slice(0, 6)).toEqual([
      "state.score: 0 -> 1",
      "#door: added",
      "#boss: removed",
      "#hero: x 0 -> 5",
      "Sprite e3: removed",
      "Sprite e10: x 0 -> 1",
    ]);
    expect(lines).toHaveLength(31);
    expect(lines[30]).toBe("... 15 more changes");
  });

  test("what happened in between is told", () => {
    const seen = {
      nodes: new Map<string, any>([
        ["e1", { label: "#hero", tag: "Sprite", isNamed: true, ranges: new Map([["y", { min: -80, max: 0 }], ["x", { min: 0, max: 5 }]]) }],
        ["e5", { label: "#bullet", tag: "Rect", isNamed: true, ranges: new Map() }],
        ["e6", { label: "Rect e6", tag: "Rect", isNamed: false, ranges: new Map() }],
        ["e7", { label: "Rect e7", tag: "Rect", isNamed: false, ranges: new Map() }],
      ]),
      state: new Map([["lives", { min: 1, max: 3 }], ["score", { min: 0, max: 2 }]]),
    };
    const before = snapshot([element("e1", 0, "hero")], { lives: 3, score: 0 });
    const after = snapshot([element("e1", 5, "hero")], { lives: 3, score: 2 });
    expect(describeChanges(before, after, seen)).toEqual([
      "state.lives: 3 -> 3 (min 1)",
      "state.score: 0 -> 2",
      "#bullet: added then removed",
      "#hero: x 0 -> 5, y 0 -> 0 (min -80)",
      "2 Rect: added then removed",
    ]);
  });

  test("nothing is listed when nothing changed", () => {
    expect(describeChanges(snapshot(crowd(0)), snapshot(crowd(0)))).toEqual([]);
  });
});
