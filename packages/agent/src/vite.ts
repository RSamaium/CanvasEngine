import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { BOOT_KEY, PAGE_KEY, RUNNER_PATH, type BootOptions } from "./protocol";

export interface CanvasEngineAgentOptions {
  /** Also offers the tools to the agent of the browser, through WebMCP. Default: false. */
  webmcp?: boolean;
}

const RUNNER_ID = "virtual:canvasengine-agent/run";
const RELOAD_ID = "virtual:canvasengine-agent/reload";

let pageScript: string | undefined;

/** The script of the page, built next to this file. */
export function readPageScript(): string {
  if (pageScript) return pageScript;
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "page.global.js");
  // A closing tag in a string would end the inline script
  return (pageScript = readFileSync(file, "utf8").replace(/<\/script/gi, "<\\/script"));
}

/**
 * Turns the path of a component into the one Vite serves, and refuses what is
 * not a component of the project.
 */
export function resolveComponent(root: string, component: string): string {
  const file = path.resolve(root, component.replace(/^\/+/, ""));
  const relative = path.relative(root, file);
  if (relative.startsWith("..") || path.isAbsolute(relative) || !file.endsWith(".ce")) {
    throw new Error(`"${component}" is not a .ce file of the project.`);
  }
  if (!existsSync(file)) throw new Error(`The component "${component}" does not exist in ${root}.`);
  return `/${relative.split(path.sep).join("/")}`;
}

/** Whether the first tag of the template is `<Canvas>`. */
const isCanvasRoot = (source: string) =>
  /^\s*<Canvas\b/.test(source.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ""));

/** Module that shows one component, with props that can change afterwards. */
function runnerModule(root: string, component: string, props: string): string {
  const url = resolveComponent(root, component);
  const wrapped = !isCanvasRoot(readFileSync(path.join(root, url), "utf8"));
  // In a Container, x and y are free: a Canvas lays its children out itself
  const root$ = wrapped
    ? `() => h(Canvas, { backgroundColor: "#202020" }, h(Container, {}, h(Component, props)))`
    : `() => h(Component, props)`;
  return `
import { bootstrapCanvas, Canvas, Container, h, signal } from "canvasengine";
import Component from ${JSON.stringify(url)};

const values = ${JSON.stringify(JSON.parse(props))};
const props = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, signal(value)]));
const agent = globalThis[${JSON.stringify(PAGE_KEY)}];
if (agent) agent.propSignals = props;

bootstrapCanvas(document.getElementById("root"), ${root$});
`;
}

const RUNNER_HTML = (query: string) => `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <title>CanvasEngine component</title>
    <style>html, body, #root { margin: 0; width: 100vw; height: 100vh; overflow: hidden; }</style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/@id/__x00__${RUNNER_ID}${query}"></script>
  </body>
</html>`;

/**
 * Adds the remote control of CanvasEngine to the pages of the dev server. It
 * is available in the console as `$game`. Nothing is added to a build.
 *
 * @example
 * ```ts
 * import { defineConfig } from "vite"
 * import canvasengine from "@canvasengine/compiler"
 * import canvasengineAgent from "@canvasengine/agent/vite"
 *
 * export default defineConfig({
 *   plugins: [canvasengine(), canvasengineAgent()]
 * })
 * ```
 */
export default function canvasengineAgent({ webmcp = false }: CanvasEngineAgentOptions = {}): Plugin {
  let root = process.cwd();
  const boot: BootOptions = { webmcp };

  return {
    name: "canvasengine-agent",
    apply: "serve",
    configResolved(config) {
      root = config.root;
    },
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const url = new URL(request.url ?? "/", "http://localhost");
        if (url.pathname !== RUNNER_PATH) return next();
        try {
          const component = resolveComponent(root, url.searchParams.get("component") ?? "");
          const props = JSON.stringify(JSON.parse(url.searchParams.get("props") ?? "{}"));
          const query = `?${new URLSearchParams({ show: component, props })}`.replace(/&/g, "&amp;");
          response.setHeader("Content-Type", "text/html");
          response.end(await server.transformIndexHtml(request.url!, RUNNER_HTML(query)));
        } catch (error) {
          response.statusCode = 400;
          response.setHeader("Content-Type", "text/plain");
          response.end((error as Error).message);
        }
      });
    },
    resolveId(id) {
      const name = id.replace(/^\0/, "");
      if (name === RELOAD_ID || name.startsWith(`${RUNNER_ID}?`)) return `\0${name}`;
    },
    load(id) {
      if (id === `\0${RELOAD_ID}`) {
        // Vite reloads the page from a timer, which would never run while the time is paused
        return `import.meta.hot?.on("vite:beforeFullReload", () => globalThis[${JSON.stringify(PAGE_KEY)}]?.driver.resume())`;
      }
      if (id.startsWith(`\0${RUNNER_ID}?`)) {
        // Vite adds its own parameters, such as ?t= after an edit
        const query = new URLSearchParams(id.slice(id.indexOf("?") + 1));
        return runnerModule(root, query.get("show") ?? "", query.get("props") ?? "{}");
      }
    },
    transformIndexHtml: {
      order: "pre",
      handler: () => [
        {
          tag: "script",
          children: `globalThis[${JSON.stringify(BOOT_KEY)}] ??= ${JSON.stringify(boot)};\n${readPageScript()}`,
          injectTo: "head-prepend",
        },
        { tag: "script", attrs: { type: "module", src: `/@id/__x00__${RELOAD_ID}` }, injectTo: "head" },
      ],
    },
  };
}
