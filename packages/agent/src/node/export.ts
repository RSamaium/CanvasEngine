import type { ActionResult } from "../driver";
import type { ActionName } from "../tools";
import type { RunOptions } from "./session";

/** A call that played the game, and what it answered. */
export interface PlayedStep {
  tool: "act" | "step" | "film" | "state" | "set_props";
  args: any;
  result: Pick<ActionResult, "framesLeft" | "reached" | "played">;
}

export interface PlayedGame {
  run: RunOptions;
  steps: PlayedStep[];
}

export interface TestOptions {
  name: string;
  /** Conditions that are true at the end. */
  expect: string[];
  /** Size of the page, when it is not the default one. */
  width?: number;
  height?: number;
  gpu?: boolean;
}

type Call = [method: string, ...args: unknown[]];

const targetOf = ({ target, x, y }: any) => target ?? { x, y };
const endOf = ({ to, toX, toY }: any) => to ?? { x: toX, y: toY };

/** Longer waits stay apart: a test fails when the game is too slow to play all the frames of a call. */
const LONGEST_WAIT = 600;

/** The method of `Game` that does the same as each action. */
const ACTIONS: Record<ActionName, (args: any) => Call> = {
  press: ({ key, frames }) => ["press", key, { frames }],
  key_down: ({ key }) => ["keyDown", key],
  key_up: ({ key }) => ["keyUp", key],
  stick: ({ x, y, side, frames }) => ["stick", { x, y }, { side, frames }],
  click: ({ frames, button, ...args }) => ["click", targetOf(args), { frames, button }],
  hover: (args) => ["hover", targetOf(args)],
  drag: ({ frames, button, ...args }) => ["drag", targetOf(args), endOf(args), { frames, button }],
  wheel: ({ deltaY, ...args }) => ["wheel", targetOf(args), deltaY],
  type: ({ text, target }) => ["type", text, target],
  tap: ({ frames, ...args }) => ["tap", targetOf(args), { frames }],
  pinch: ({ scale, frames, ...args }) => ["pinch", targetOf(args), scale, { frames }],
  touch_down: ({ finger, ...args }) => ["touchDown", targetOf(args), { finger }],
  touch_move: ({ finger, frames, ...args }) => ["touchMove", endOf(args), { finger, frames }],
  touch_up: ({ finger }) => ["touchUp", { finger }],
};

/**
 * Writes the Vitest test that plays a game again.
 *
 * @returns The code, and what its reader has to know.
 */
export function writeTest({ run, steps }: PlayedGame, { name, expect, width, height, gpu }: TestOptions): { code: string; notes: string[] } {
  const notes = new Set<string>();
  const calls: Call[] = [];
  /** Two waits in a row are one, as the agent only looked at the game between them. */
  const wait = (frames: number) => {
    const last = calls.at(-1);
    const total = last?.[0] === "step" ? (last[1] as number) + frames : Infinity;
    if (total <= LONGEST_WAIT) last![1] = total;
    else calls.push(["step", frames]);
  };

  for (const { tool, args, result } of steps) {
    const framesLeft = result.framesLeft ?? 0;
    if (framesLeft) notes.add("The game was slow when it was played: the test may need a longer timeout in the options of run.");
    if (tool === "step" && args.until !== undefined) {
      if (result.reached) {
        calls.push(["stepUntil", args.until, { frames: args.frames }]);
      } else {
        notes.add(`"${args.until}" was not reached when it was played: the test plays the same ${result.played} frames.`);
        wait(result.played!);
      }
    } else if (tool === "step" || tool === "film") {
      wait((args.frames ?? (tool === "film" ? 60 : 1)) - framesLeft);
    } else if (tool === "act") {
      for (const target of [args.target, args.to]) {
        if (/^e\d+$/.test(target)) {
          notes.add(`"${target}" is a name given by the agent, which changes with the scene: give an id to this element, then play again.`);
        }
      }
      const frames = args.frames ?? (/^(drag|pinch|touch_move)$/.test(args.action) ? 10 : 3);
      calls.push(ACTIONS[args.action as ActionName](framesLeft ? { ...args, frames: Math.max(1, frames - framesLeft) } : args));
    } else {
      calls.push(tool === "state" ? ["setState", args.set] : ["setProps", args.props]);
    }
  }

  const { component, page = "/", ...options } = run;
  const lines = [
    `game = await ${writeCall(["run", component ?? page, { ...options, width, height, gpu }])}`,
    ...calls.map((call) => `await game.${writeCall(call)}`),
    "",
    ...expect.map((condition) => `await game.${writeCall(["expect", condition])}`),
    "expect(await game.errors()).toEqual([])",
  ];
  const code = `// @vitest-environment node
import { afterEach, expect, test } from "vitest"
import { run, type Game } from "@canvasengine/agent/vitest"

let game: Game
afterEach(() => game?.close())

test(${JSON.stringify(name)}, async () => {
${lines.map((line) => (line ? `  ${line}` : "")).join("\n")}
}, 60_000)
`;
  return { code, notes: [...notes] };
}

/** `press("right", { frames: 30 })`, without the arguments that were not given. */
function writeCall([method, ...args]: Call): string {
  const isGiven = (value: unknown) => {
    if (!isObject(value)) return value !== undefined;
    const items = Object.values(value);
    return !items.length || items.some((item) => item !== undefined);
  };
  while (args.length && !isGiven(args.at(-1))) args.pop();
  return `${method}(${args.map(toCode).join(", ")})`;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** A value that came as JSON, written as a developer does. */
function toCode(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(toCode).join(", ")}]`;
  if (!isObject(value)) return JSON.stringify(value);
  const entries = Object.entries(value).filter(([, item]) => item !== undefined);
  if (!entries.length) return "{}";
  return `{ ${entries.map(([key, item]) => `${/^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key)}: ${toCode(item)}`).join(", ")} }`;
}
