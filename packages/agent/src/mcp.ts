/**
 * MCP server on the standard input and output, for Claude Code, Cursor and
 * other clients.
 *
 * Options: `--root <folder>`, `--headed`, `--gpu`, `--width <px>`,
 * `--height <px>`, `--timeout <ms>`.
 */
import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcpServer } from "./node/server";
import { AgentSession } from "./node/session";

const { values } = parseArgs({
  options: {
    root: { type: "string" },
    headed: { type: "boolean" },
    gpu: { type: "boolean" },
    width: { type: "string" },
    height: { type: "string" },
    timeout: { type: "string" },
  },
});
const toWhole = (name: string, unit: string, text?: string) => {
  if (text === undefined) return undefined;
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1) throw new Error(`--${name} must be a number of ${unit}`);
  return value;
};

// Standard output carries the protocol: what a plugin of the project prints goes to the error output
console.log = console.info = console.debug = console.error;

const session = new AgentSession({
  root: values.root,
  headed: values.headed,
  gpu: values.gpu,
  width: toWhole("width", "pixels", values.width),
  height: toWhole("height", "pixels", values.height),
  timeout: toWhole("timeout", "milliseconds", values.timeout),
});

let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await session.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
// The client is gone
process.stdin.on("end", stop);

await createMcpServer(session).connect(new StdioServerTransport());
