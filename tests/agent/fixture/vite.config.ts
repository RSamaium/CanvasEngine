import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import canvasengine from "../../../packages/compiler/dist/index.js";

const packages = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../packages");

export default defineConfig({
  plugins: [canvasengine(), {
    name: "slow-answer",
    configureServer(server) {
      // Would break the MCP server if it reached its standard output
      if (process.env.FIXTURE_PRINTS) console.log("Printed by the project");
      // The library which places the elements comes late, as with a slow network
      server.middlewares.use((request, _response, next) => {
        if (request.url?.includes("/layoutLibrary")) setTimeout(next, 300);
        else next();
      });
      server.middlewares.use("/slow", (request, response) => {
        const wait = Number(new URL(request.url!, "http://localhost").searchParams.get("ms"));
        setTimeout(() => response.end(), wait);
      });
    },
  }],
  define: { __VERSION__: JSON.stringify("1.0.0") },
  resolve: {
    alias: {
      canvasengine: path.join(packages, "core/src/index.ts"),
      "@canvasengine/agent": path.join(packages, "agent/dist/index.js"),
    },
  },
  server: { fs: { allow: [path.dirname(packages)] } },
});
