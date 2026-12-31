import { readFileSync } from "node:fs";
import path from "node:path";
import { validate, type Schema } from "../schema";
import { catalog, checkComponents, COMMON_PROPS, findComponents, PRESETS, readComponentProps } from "./check";
import type { AgentSession } from "./session";
import { resolveComponent } from "../vite";

interface HostTool {
  name: string;
  description: string;
  inputSchema: Schema;
  readOnly: boolean;
  execute(session: AgentSession, args: any): Promise<any>;
}

const object = (properties: Record<string, Schema> = {}, required: string[] = []): Schema => ({
  type: "object", properties, required, additionalProperties: false,
});

const define = (tool: HostTool): HostTool => ({
  ...tool,
  async execute(session, args = {}) {
    const problem = validate(tool.inputSchema, args);
    if (problem) throw new Error(problem);
    return tool.execute(session, args);
  },
});

/** Tools that need the files of the project, or that start the game. */
export const hostTools: HostTool[] = [
  define({
    name: "describe",
    description:
      "Know what can be written. Without name: the components of the project with their props, those of the engine, and those of @canvasengine/presets (weather, fog of war, particles, lights...), a package to install. With the name of one of them (Sprite, Weather): its props and their types. With the path of a .ce file: its props and events.",
    inputSchema: object({ name: { type: "string", description: "Sprite, Weather, or src/hero.ce" } }),
    readOnly: true,
    async execute(session, { name }) {
      const read = (file: string) => {
        try {
          return readComponentProps(readFileSync(file, "utf8"), file) ?? { props: {}, emits: [] };
        } catch {
          return { error: "Does not compile: call check." };
        }
      };
      if (!name) {
        return {
          project: Object.fromEntries(findComponents(session.root).map((file) => [path.relative(session.root, file), read(file)])),
          engine: Object.keys(catalog.components),
          exports: catalog.exports,
          presets: Object.keys(catalog.presets.components),
          presetsExports: catalog.presets.exports.filter((item) => !Object.hasOwn(catalog.presets.components, item)),
        };
      }
      if (name.endsWith(".ce")) return { [name]: read(path.join(session.root, resolveComponent(session.root, name))) };
      if (Object.hasOwn(catalog.presets.components, name)) {
        return { [name]: catalog.presets.components[name], from: PRESETS, alsoAccepted: ["the props of Container", ...COMMON_PROPS] };
      }
      if (!Object.hasOwn(catalog.components, name)) {
        throw new Error(
          `Unknown component "${name}". Engine: ${Object.keys(catalog.components).join(", ")}. ` +
          `Presets: ${Object.keys(catalog.presets.components).join(", ")}. For the project, give a path that ends with .ce.`,
        );
      }
      return { [name]: catalog.components[name], alsoAccepted: [...COMMON_PROPS] };
    },
  }),
  define({
    name: "check",
    description:
      "Check components without running them: syntax, names that do not exist, missing imports, unknown or missing props. Call it after each edit, before run. A component without issue can still behave wrongly: play it.",
    inputSchema: object({ files: { type: "array", items: { type: "string" }, description: "Paths of .ce files. Default: all the project." } }),
    readOnly: true,
    async execute(session, { files }) {
      const targets = files
        ? files.map((file: string) => path.join(session.root, resolveComponent(session.root, file)))
        : findComponents(session.root);
      const issues = checkComponents(session.root, targets, await session.getDefinedNames());
      return { ok: !issues.some(({ severity }) => severity === "error"), checked: targets.length, issues };
    },
  }),
  define({
    name: "run",
    description:
      "Start the game, or one component alone, in a new page, and stop the time on its first frames. Returns the scene, or the errors. Call it again after an edit: the page does not follow the files. Then use act, step and inspect.",
    inputSchema: object({
      component: { type: "string", description: "Path of a .ce file to show alone. Default: the page of the project." },
      props: { type: "object", description: "Props for the component. Only those given here can change later with set_props." },
      page: { type: "string", description: "Page of the project, such as /?level=2. Default: /" },
      touch: { type: "boolean", description: "The page has a touch screen, as on a phone, for a game that shows its joystick only there. Default: false" },
      seed: { type: "integer", description: "Seed of Math.random(), the same on each run. Default: 1" },
    }),
    readOnly: false,
    async execute(session, args) {
      if (args.component && args.page) throw new Error("Give component or page, not both.");
      if (args.props && !args.component) throw new Error("props needs component.");
      return session.run(args);
    },
  }),
  define({
    name: "set_props",
    description: "Change props of the component started with run({ component, props }), then play one frame. Returns what changed.",
    inputSchema: object({ props: { type: "object" } }, ["props"]),
    readOnly: false,
    execute: (session, { props }) => session.setProps(props),
  }),
  define({
    name: "export_test",
    description:
      "Write a Vitest test that plays the game again, with every act, step, state and set_props since the last run, then verifies what you expect. To get a short test: run, play only what matters, export. Returns the code: put it in a file such as tests/coin.spec.ts, then run it. notes tells what to fix first, and what is false for now: a test that fails can show a bug to correct.",
    inputSchema: object({
      name: { type: "string", description: "What the test shows: the hero takes the coin" },
      expect: {
        type: "array",
        items: { type: "string" },
        description: "What is true at the end, at least one condition written as in step until: \"state.score == 1\", \"#coin.visible == false\", \"#boss gone\"",
      },
    }, ["name", "expect"]),
    readOnly: true,
    async execute(session, { name, expect }) {
      if (!expect.length) throw new Error("expect needs at least one condition: a test that verifies nothing always passes.");
      return session.exportTest({ name, expect });
    },
  }),
  define({
    name: "stop",
    description: "Close the game and its browser.",
    inputSchema: object(),
    readOnly: false,
    async execute(session) {
      await session.stop();
      return { ok: true };
    },
  }),
];
