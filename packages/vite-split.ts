import { relative } from "node:path";

/**
 * One file for each module, so the bundler of a game keeps only what the game uses.
 * The libraries go to `vendor`: npm never publishes a folder called `node_modules`.
 */
export const splitOutput = (root: string) => ({
  format: "es" as const,
  dir: "dist",
  preserveModules: true,
  preserveModulesRoot: `${root}/src`,
  entryFileNames: (chunk: { name: string; facadeModuleId?: string | null }) => {
    const id = (chunk.facadeModuleId ?? chunk.name).replace(/\\/g, "/").replace(/\0/g, "").replace(/\?.*$/, "");
    const library = id.split("node_modules/").pop()!;
    if (library !== id) return `vendor/${library.replace(/\.[cm]?[jt]s$/, "")}.js`;
    const path = relative(`${root}/src`, id).replace(/\\/g, "/");
    if (!path.startsWith("..") && id.startsWith("/")) return `${path.replace(/\.[cm]?[jt]s$/, "")}.js`;
    const own = /packages\/([^/]+)\/(?:dist|lib|src)\/(.*)$/.exec(id);
    return own ? `vendor/${own[1]}/${own[2].replace(/\.[cm]?[jt]s$/, "")}.js` : `vendor/${chunk.name.replace(/[^\w/.-]/g, "_")}.js`;
  },
});
