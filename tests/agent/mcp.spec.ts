// @vitest-environment node
import { execFile, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { findBrowser } from "../../packages/agent/src/node/chrome";
import { createMcpServer } from "../../packages/agent/src/node/server";

const root = path.join(__dirname, "fixture");
const dist = path.join(__dirname, "../../packages/agent/dist/mcp.js");
const read = (file: string) => readFileSync(path.join(__dirname, "../..", file), "utf8");

let client: Client;
afterEach(() => client?.close());

const newClient = () => (client = new Client({ name: "test", version: "1.0.0" }));

/** Calls a tool, and reads its texts: JSON first, then the scene. */
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const { content, isError = false } = (await client.callTool({ name, arguments: args })) as any;
  const texts = content.filter((item: any) => item.type === "text").map((item: any) => item.text);
  const image = content.find((item: any) => item.type === "image");
  return { isError, text: texts[0], json: () => JSON.parse(texts[0]), scene: texts[1], image };
};

const isPng = (image: any) =>
  image.mimeType === "image/png" && Buffer.from(image.data, "base64").subarray(1, 4).toString() === "PNG";

describe("the MCP server", () => {
  const connect = async (session = {}) => {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createMcpServer({ root, getDefinedNames: async () => ["__VERSION__"], ...session } as any).connect(serverSide);
    await newClient().connect(clientSide);
  };

  test("presents its tools, all of them documented", async () => {
    await connect();
    expect(client.getInstructions()).toContain("check, then run");
    const { tools } = await client.listTools();
    const names = tools.map(({ name }) => name);

    const [, section] = read("docs/agent/mcp.md").split("\n## Tools\n");
    const documented = [...section.split("\n## ")[0].matchAll(/^\| `(\w+)` \|/gm)].map(([, name]) => name);
    expect(names.sort()).toEqual(documented.sort());
    for (const { name, description, inputSchema } of tools) {
      expect(description, name).toBeTruthy();
      expect(inputSchema, name).toMatchObject({ type: "object", additionalProperties: false });
    }
    // A client can call these without asking the user
    const readOnly = tools.filter(({ annotations }) => annotations?.readOnlyHint).map(({ name }) => name);
    expect(readOnly.sort()).toEqual(["check", "describe", "export_test", "inspect", "logs", "screenshot"]);
  });

  test("checks and describes the components without a browser", async () => {
    await connect();
    expect((await call("check", { files: ["src/game.ce"] })).json()).toEqual({ ok: true, checked: 1, issues: [] });
    expect((await call("check", { files: ["src/wrong.ce"] })).json().ok).toBe(false);
    expect((await call("describe", { name: "src/hero.ce" })).json()["src/hero.ce"].props).toHaveProperty("label");
    expect((await call("describe")).json()).toMatchObject({ engine: expect.arrayContaining(["Sprite"]) });
  }, 20_000); // it loads TypeScript, which is slow when the other tests run at the same time

  test("answers a wrong call with what to write instead", async () => {
    const session = { call: vi.fn(), run: vi.fn(), screenshot: vi.fn() };
    await connect(session);
    const refused = async (name: string, args: Record<string, unknown>, message: string) => {
      const { isError, text } = await call(name, args);
      expect({ isError, text }).toEqual({ isError: true, text: expect.stringContaining(message) });
    };
    await refused("jump", {}, 'Unknown tool "jump"');
    await refused("constructor", {}, 'Unknown tool "constructor"');
    await refused("run", { file: "src/hero.ce" }, "arguments.file does not exist. Known: component");
    await refused("run", { component: "src/hero.ce", page: "/" }, "not both");
    await refused("run", { props: {} }, "props needs component");
    await refused("screenshot", { target: "#hero" }, "arguments.target does not exist. Known: selector");
    await refused("export_test", { name: "a game" }, "expect");
    await refused("export_test", { name: "a game", expect: [] }, "at least one condition");
    await refused("describe", { name: "Sprit" }, 'Unknown component "Sprit"');
    expect(session.run).not.toHaveBeenCalled();
    expect(session.screenshot).not.toHaveBeenCalled();
  });

  test("sends the scene and the images apart from the result", async () => {
    await connect({
      run: async () => ({ ok: true, url: "/", scene: "e1 Canvas\n  e2 Rect #hero" }),
      call: async () => ({ frame: 60, changed: [], image: "data:image/png;base64,AAAA" }),
      screenshot: async () => "BBBB",
      exportTest: async () => ({ code: 'test("a game")', notes: [] }),
    });
    expect((await client.callTool({ name: "export_test", arguments: { name: "a game", expect: ["#hero exists"] } })).content).toEqual([
      { type: "text", text: '{"notes":[]}' },
      { type: "text", text: 'test("a game")' },
    ]);
    expect(await client.callTool({ name: "run" })).toMatchObject({
      isError: false,
      content: [{ type: "text", text: '{"ok":true,"url":"/"}' }, { type: "text", text: "e1 Canvas\n  e2 Rect #hero" }],
    });
    expect((await client.callTool({ name: "film" })).content).toEqual([
      { type: "text", text: '{"frame":60,"changed":[]}' },
      { type: "image", data: "AAAA", mimeType: "image/png" },
    ]);
    expect((await client.callTool({ name: "screenshot" })).content).toEqual([{ type: "image", data: "BBBB", mimeType: "image/png" }]);
  });

  test("tells that a game which does not start is an error", async () => {
    await connect({ run: async () => ({ ok: false, compileErrors: ["Unclosed expression"] }) });
    const { isError, json } = await call("run");
    expect(isError).toBe(true);
    expect(json().compileErrors).toEqual(["Unclosed expression"]);
  });

  test("plays the calls one after the other, also after a failure", async () => {
    const steps: string[] = [];
    await connect({
      call: async (name: string) => {
        steps.push(`${name} starts`);
        await new Promise((resolve) => setTimeout(resolve, 20));
        steps.push(`${name} ends`);
        if (name === "act") throw new Error("No element");
        return {};
      },
    });
    const answers = await Promise.all([call("act"), call("step"), call("logs")]);
    expect(answers.map(({ isError }) => isError)).toEqual([true, false, false]);
    expect(steps).toEqual(["act starts", "act ends", "step starts", "step ends", "logs starts", "logs ends"]);
  });
});

// The page script exists only once the package is built
describe.skipIf(!existsSync(dist))("the command of the MCP server", { timeout: 60_000 }, () => {
  test("refuses a wrong option", () => {
    const start = (...args: string[]) => spawnSync(process.execPath, [dist, ...args], { encoding: "utf8", timeout: 20_000 });
    const wrong = start("--width", "large");
    expect(wrong.status).toBe(1);
    expect(wrong.stderr).toContain("--width must be a number of pixels");
    expect(start("--rot", root).stderr).toContain("Unknown option '--rot'");
  });

  /** Its own copy of the project: the tests that run at the same time put their files in the other one. */
  const copyProject = () => {
    const project = mkdtempSync(path.join(__dirname, "fixture-"));
    onTestFinished(() => rmSync(project, { recursive: true, force: true }));
    cpSync(root, project, { recursive: true, filter: (file) => path.basename(file) !== "node_modules" });
    return project;
  };

  test.skipIf(!findBrowser())("writes a test that plays the game again", async () => {
    const project = copyProject();
    await newClient().connect(new StdioClientTransport({ command: process.execPath, args: [dist, "--root", project], cwd: project }));
    expect((await call("export_test", { name: "a game", expect: ["#hero exists"] })).text).toBe("No game is running. Call run first.");
    // Only what follows the last run is in the test
    await call("run", { component: "src/hero.ce" });
    await call("act", { action: "press", key: "left" });
    await call("run");
    await call("step", { frames: 20 });
    await call("inspect", { selector: "#hero" });
    await call("step", { frames: 10 });
    await call("act", { action: "key_down", key: "right" });
    await call("step", { until: "state.score > 0" });
    await call("act", { action: "key_up", key: "right" });
    await call("act", { action: "click", target: "#nothing" });
    await call("act", { action: "click", target: "#play" });

    const wrong = await call("export_test", { name: "a game", expect: ["state.score == 4", "#enemy exists"] });
    expect(wrong.json().notes).toEqual(['The test fails for now: "state.score == 4" is false: it is 1.']);
    expect((await call("export_test", { name: "a game", expect: ["#boss gone"] })).text).toContain('No element matches "#boss"');

    const name = "the hero takes the coin";
    const exported = await call("export_test", { name, expect: ["state.score == 1", "#coin.visible == false", "#enemy exists"] });
    expect(exported.json()).toEqual({ notes: [] });
    // The code comes where run gives its scene
    const code = exported.scene;
    expect(code.split("\n").filter((line: string) => /^  await/.test(line))).toEqual([
      "  await game.step(30)",
      '  await game.keyDown("right")',
      '  await game.stepUntil("state.score > 0")',
      '  await game.keyUp("right")',
      '  await game.click("#play")',
      '  await game.expect("state.score == 1")',
      '  await game.expect("#coin.visible == false")',
      '  await game.expect("#enemy exists")',
    ]);
    await client.close();

    // As the user does, with a Vitest of its own
    const alias = { "@canvasengine/agent/vitest": path.join(path.dirname(dist), "vitest.js") };
    writeFileSync(path.join(project, "vitest.config.ts"), `export default { test: { include: ["tests/*.spec.ts"] }, resolve: { alias: ${JSON.stringify(alias)} } }`);
    mkdirSync(path.join(project, "tests"));
    writeFileSync(path.join(project, "tests/coin.spec.ts"), code);
    const vitest = path.join(__dirname, "../../node_modules/vitest/vitest.mjs");
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|NODE_ENV|TEST|DEV|PROD|SSR|MODE)/.test(key)));
    const play = () => new Promise<{ passed: boolean; output: string }>((resolve) => {
      execFile(process.execPath, [vitest, "run"], { cwd: project, env, timeout: 40_000 }, (error, stdout, stderr) => {
        resolve({ passed: !error, output: stdout + stderr });
      });
    });
    const first = await play();
    expect(first.output).toContain("1 passed");
    expect(first.passed).toBe(true);

    // A game that is broken later does not pass
    const game = path.join(project, "src/game.ce");
    writeFileSync(game, readFileSync(game, "utf8").replace("hasCoin.set(false);", ""));
    const second = await play();
    expect(second.passed).toBe(false);
  });

  // Mesa, which gives its graphics card to Chrome on Linux, can be told to do without it
  test.skipIf(!findBrowser() || process.platform !== "linux").each([
    ["the graphics card, when there is one", {}],
    ["the processor, when there is no graphics card", { LIBGL_ALWAYS_SOFTWARE: "1" }],
  ])("draws with %s", async (_, env) => {
    await newClient().connect(new StdioClientTransport({
      command: process.execPath, args: [dist, "--root", copyProject(), "--gpu"], env: { ...(process.env as Record<string, string>), ...env },
    }));
    const { ok, graphics, warning } = (await call("run")).json();
    expect(ok).toBe(true);
    expect(graphics).toMatch(/^WebGL: \S/);
    const isSoftware = graphics.includes("SwiftShader");
    if ("LIBGL_ALWAYS_SOFTWARE" in env) expect(isSoftware).toBe(true);
    expect(warning).toEqual(isSoftware ? expect.stringContaining("No graphics card can be used here") : undefined);

    expect((await call("act", { action: "press", key: "right", frames: 60 })).json().changed).toContain("state.score: 0 -> 1");
    expect(isPng((await call("film", { frames: 10, shots: 2 })).image)).toBe(true);
    expect((await call("export_test", { name: "a game", expect: ["state.score == 1"] })).scene).toContain('run("/", { gpu: true })');
  });

  test.skipIf(!findBrowser())("plays a game, and leaves nothing behind", async () => {
    const project = copyProject();
    const caches = () => readdirSync(path.join(project, "node_modules/.vite-canvasengine-agent"));
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [dist, "--root", project, "--width", "1000"],
      env: { ...(process.env as Record<string, string>), FIXTURE_PRINTS: "1" },
      stderr: "pipe",
    });
    let printed = "";
    transport.stderr!.on("data", (chunk) => (printed += chunk));
    newClient();
    // What is printed on the standard output, other than the protocol, comes here
    const problems: Error[] = [];
    client.onerror = (error) => problems.push(error);
    await client.connect(transport);
    const { pid } = transport;

    expect((await call("inspect")).text).toBe("No game is running. Call run first.");

    const started = await call("run");
    expect(started.json()).toMatchObject({ ok: true, url: "/", canvas: "1000x720" });
    expect(started.json()).not.toHaveProperty("graphics");
    expect(started.scene).toContain("#hero");

    expect((await call("act", { action: "key_down", key: "right" })).isError).toBe(false);
    expect((await call("step", { until: "state.score > 0" })).json()).toMatchObject({ reached: true });
    expect((await call("act", { action: "click", target: "#nothing" })).text).toContain("Ids in the scene: #hero");

    const film = await call("film", { frames: 10, shots: 2, selector: "#hero" });
    expect(film.json().changed.join()).toContain("#hero: x");
    expect(isPng(film.image)).toBe(true);
    expect(isPng((await call("screenshot")).image)).toBe(true);

    const alone = await call("run", { component: "src/hero.ce", props: { label: "Alice" } });
    expect(alone.scene).toContain("Alice");
    expect((await call("set_props", { props: { label: "Bob" } })).json().changed.join()).toContain("Bob");

    const broken = await call("run", { component: "src/syntax.ce" });
    expect(broken.isError).toBe(true);
    expect(broken.text).toContain("Unclosed expression");
    expect(caches()).toHaveLength(1);

    // As when the user closes the client, without calling stop
    await client.close();
    await vi.waitFor(() => expect(() => process.kill(pid!, 0)).toThrow("ESRCH"), 10_000);
    expect(caches()).toEqual([]);
    expect(printed).toContain("Printed by the project");
    expect(problems).toEqual([]);
  });
});
