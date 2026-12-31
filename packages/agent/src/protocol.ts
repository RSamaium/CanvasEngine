import type { Driver, LogEntry } from "./driver";
import type { AgentToolName, tools } from "./tools";

/** Where the page keeps the agent, and what it was started with. */
export const PAGE_KEY = "__CANVASENGINE_AGENT__";
export const BOOT_KEY = "__CANVASENGINE_AGENT_BOOT__";
/** Page that shows one component alone. */
export const RUNNER_PATH = "/__canvasengine/run";

export interface BootOptions {
  paused?: boolean;
  seed?: number;
  /** See `DriverOptions`. */
  maxDuration?: number;
  /** See `DriverOptions`. */
  hidden?: boolean;
  webmcp?: boolean;
}

export interface PageAgent {
  driver: Driver;
  tools: typeof tools;
  /** Props of the component shown alone, or `null` on a page of the project. */
  propSignals: Record<string, { set(value: any): void }> | null;
  start(): Promise<{ ok: boolean; problem?: string }>;
  /** Errors of a game that did not start. */
  failure(): { errors: LogEntry[] };
  call(name: AgentToolName, args: any): Promise<any>;
  setProps(props: Record<string, any>): Promise<any>;
}
