const STATE_KEY = Symbol.for("canvasengine.agent.state");

/** Values a game shares with the agent. `null` when no agent is on the page. */
export const getExposedState = (): Record<string, any> | null =>
  (globalThis as any)[STATE_KEY] ?? null;

/** Opens the page to `expose()`. Called by the driver. */
export const enableExpose = (): Record<string, any> =>
  ((globalThis as any)[STATE_KEY] ??= {});

/**
 * Shares the state of a game with the agent, under a name it can read and,
 * for a writable signal, change. Does nothing when no agent is on the page,
 * so it can stay in the code of a published game.
 *
 * @param values - Signals, plain values, or functions that return a value.
 *
 * @example
 * ```ts
 * import { expose } from "@canvasengine/agent"
 *
 * const score = signal(0)
 * expose({ score, enemies: () => enemies().length })
 * ```
 */
export function expose(values: Record<string, any>): void {
  const state = getExposedState();
  if (state) Object.assign(state, values);
}
