/**
 * Runs in the page before any code of the game, as a classic script. Built
 * into one file, which the Vite plugin and the MCP server insert as text.
 */
import { createDriver } from "./driver";
import { tools, type AgentToolName } from "./tools";
import { registerWebMcp } from "./webmcp";
import { BOOT_KEY, PAGE_KEY, type BootOptions, type PageAgent } from "./protocol";

const target = globalThis as any;

if (!target[PAGE_KEY]) {
  const boot: BootOptions = target[BOOT_KEY] ?? {};
  const driver = createDriver({ paused: boot.paused, maxDuration: boot.maxDuration, hidden: boot.hidden });
  // From the first script, so that a slow loading does not play a part of the game
  if (boot.paused) driver.pause();
  if (boot.seed !== undefined) Math.random = seededRandom(boot.seed);

  const agent: PageAgent = {
    driver,
    tools,
    propSignals: null,
    async start() {
      const problem = await driver.ready();
      // The first frames give their place to the elements
      if (driver.hasCanvas && boot.paused) await driver.step(2);
      return { ok: driver.hasCanvas, ...(problem ? { problem } : {}) };
    },
    failure: () => ({ errors: driver.takeNewErrors() }),
    call: (name: AgentToolName, args) => tools[name].execute(driver, args),
    async setProps(props) {
      const signals = agent.propSignals;
      if (!signals) throw new Error("set_props needs a component started with run({ component }).");
      for (const name of Object.keys(props)) {
        if (!signals[name]) {
          const names = Object.keys(signals).join(", ") || "none";
          throw new Error(`"${name}" was not given to run, so it cannot change. Given: ${names}.`);
        }
      }
      const result = await driver.change(() => Object.entries(props).forEach(([name, value]) => signals[name].set(value)));
      const errors = driver.takeNewErrors();
      return errors.length ? { ...result, errors } : result;
    },
  };
  target[PAGE_KEY] = agent;
  target.$game ??= driver;
  if (boot.webmcp) void registerWebMcp({ driver });
}

/** mulberry32: small, and the same everywhere. */
function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
