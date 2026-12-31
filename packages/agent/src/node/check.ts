import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { compile } from "@canvasengine/compiler/browser";
import { parse } from "acorn";
import ts from "typescript";
import catalogJson from "../catalog.generated.json";

interface Library {
  /** Every value it exports. */
  exports: string[];
  /** Props of its components, with their types. */
  components: Record<string, Record<string, string>>;
}

export const catalog: Library & { presets: Library } = catalogJson;

export const PRESETS = "@canvasengine/presets";
const LIBRARIES = new Map<string, Library>([["canvasengine", catalog], [PRESETS, catalog.presets]]);

export interface Issue {
  /** An error breaks the game. A warning is very likely a mistake. */
  severity: "error" | "warning";
  file: string;
  line?: number;
  message: string;
}

export interface ComponentProps {
  /** Known props, with their type and default when they are written. */
  props: Record<string, { type?: string; required?: boolean; default?: string }>;
  emits: string[];
}

/** Props the engine reads on any element, but does not declare in its types. */
export const COMMON_PROPS = new Set([
  "id", "key", "controls", "sound", "onMount", "onBeforeDestroy", "on-before-destroy", "onAfterMount", "on-after-mount",
  "freeze", "tabindex", "hitArea", "hitbox", "tickStart", "dependencies", "backgroundColor", 
  "maskOf", "borderRadius", "viewportCull", "drop", "transition", "focusNavigation", "soundListenerPosition",
  "groundCaster", "fallback", "antialias", "texture",
]);
/** Components whose props are not all described by the engine. */
const OPEN_COMPONENTS = new Set(["Video", "Viewport", "Mesh", "Graphics", "Svg", "Joystick"]);

/** The same options as the Vite plugin, to accept and refuse the same code. */
const transpile = (code: string) =>
  ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.Preserve } }).outputText;

const parseModule = (code: string): any => parse(code, { sourceType: "module", ecmaVersion: "latest" });

function walk(node: any, visit: (node: any) => void) {
  if (!node || typeof node !== "object") return;
  if (typeof node.type === "string") visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((item) => walk(item, visit));
    else if (value && typeof value === "object") walk(value, visit);
  }
}

/** Edit distance, where swapping two letters counts as one edit. */
function distance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => i || j));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
}

function suggest(name: string, names: Iterable<string>): string {
  const best = [...names]
    .map((candidate) => ({ candidate, score: distance(name.toLowerCase(), candidate.toLowerCase()) }))
    .sort((a, b) => a.score - b.score)[0];
  return best && best.score <= Math.max(1, Math.floor(name.length / 3)) ? ` Did you mean "${best.candidate}"?` : "";
}

/** Line of the first place that matches, or undefined. */
function lineOf(source: string, pattern: RegExp): number | undefined {
  const index = source.search(pattern);
  return index < 0 ? undefined : source.slice(0, index).split("\n").length;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Reads the props and the events a component declares, or `null` when it declares none. */
export function readComponentProps(source: string, id: string): ComponentProps | null {
  const { code } = compile(source, id, { transpile, scopeStyles: (css) => css });
  const program = parseModule(code);
  const props: ComponentProps["props"] = {};
  const emits = new Set<string>();
  let declared = false;

  walk(program, (node) => {
    if (node.type !== "VariableDeclarator" && node.type !== "ExpressionStatement") return;
    const call = node.type === "VariableDeclarator" ? node.init : node.expression;
    const name = call?.type === "CallExpression" ? call.callee.name : undefined;
    const names = node.id?.type === "ObjectPattern"
      ? node.id.properties.flatMap((property: any) => (property.key?.name ? [property.key.name] : []))
      : [];
    if (name === "defineEmits") {
      names.forEach((item: string) => emits.add(item));
      // const emit = defineEmits(), then emit.select()
      const variable = node.id?.name;
      if (variable) walk(program, ({ type, object, property, computed }) => {
        if (type === "MemberExpression" && object.name === variable && !computed) emits.add(property.name);
      });
    }
    if (name !== "defineProps") return;
    declared = true;
    names.forEach((item: string) => (props[item] ??= {}));

    const schema = call.arguments[0];
    if (schema?.type !== "ObjectExpression") return;
    for (const { key, value } of schema.properties) {
      const prop = (props[key?.name ?? key?.value] ??= {});
      const text = (part: any) => code.slice(part.start, part.end);
      if (value?.type !== "ObjectExpression") {
        prop.type = value && text(value);
        continue;
      }
      for (const option of value.properties) {
        if (option.key?.name === "type") prop.type = text(option.value);
        if (option.key?.name === "required") prop.required = option.value.value === true;
        if (option.key?.name === "default") prop.default = text(option.value);
      }
    }
  });
  return declared || emits.size ? { props, emits: [...emits] } : null;
}

/** Finds the `.ce` files of a project. */
export function findComponents(root: string): string[] {
  const found: string[] = [];
  const visit = (folder: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || ["node_modules", "dist", "build", "coverage"].includes(entry.name)) continue;
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.name.endsWith(".ce")) found.push(file);
    }
  };
  visit(root);
  return found.sort();
}

/**
 * Checks components without running them: syntax, unknown names, imports that
 * do not exist, and props that no component reads.
 *
 * @param root - Folder of the project.
 * @param files - Absolute paths of the components.
 * @param globals - Names that exist at run time without being declared.
 */
export function checkComponents(root: string, files: string[], globals: string[] = []): Issue[] {
  const issues: Issue[] = [];
  const outputs = new Map<string, { source: string; code: string }>();

  for (const file of files) {
    const name = path.relative(root, file);
    const source = readFileSync(file, "utf8");
    try {
      const { code } = compile(source, name, { transpile, scopeStyles: (css) => css });
      outputs.set(`${file}.js`, { source, code });
      issues.push(...checkUsage(name, file, source, code));
    } catch (error) {
      issues.push({ severity: "error", file: name, message: (error as Error).message });
    }
  }

  for (const { file, name, message } of findUnknownNames(outputs, globals)) {
    const { source } = outputs.get(file)!;
    issues.push({
      severity: "error",
      file: path.relative(root, file.slice(0, -3)),
      line: name ? lineOf(source, new RegExp(`(?<![\\w$.])${escapeRegExp(name)}(?![\\w$])`)) : undefined,
      message,
    });
  }
  // The same mistake on several elements of a file is one thing to read
  const seen = new Set<string>();
  return issues.filter(({ file, line, message }) => {
    const key = `${file}:${line}:${message}`;
    return !seen.has(key) && seen.add(key);
  });
}

function checkUsage(name: string, file: string, source: string, code: string): Issue[] {
  const issues: Issue[] = [];
  const program = parseModule(code);
  const imported = new Map<string, { from: string; name: string }>();

  for (const node of program.body) {
    if (node.type !== "ImportDeclaration") continue;
    const from: string = node.source.value;
    const library = LIBRARIES.get(from);
    const importLine = () => lineOf(source, new RegExp(`["']${escapeRegExp(from)}["']`));
    for (const specifier of node.specifiers) {
      const original = specifier.type === "ImportSpecifier" ? specifier.imported.name : "default";
      imported.set(specifier.local.name, { from, name: original });
      if (library && specifier.type === "ImportSpecifier" && !library.exports.includes(original)) {
        issues.push({
          severity: "warning", file: name, line: importLine(),
          message: `"${from}" does not export "${original}".${suggest(original, library.exports)}`,
        });
      }
    }
    if (from.startsWith(".") && !existsImport(file, from)) {
      issues.push({ severity: "error", file: name, line: importLine(), message: `The import "${from}" does not exist.` });
    }
  }

  walk(program, (node) => {
    if (node.type !== "CallExpression" || node.callee.name !== "h" || node.arguments[0]?.type !== "Identifier") return;
    const tag: string = node.arguments[0].name;
    const options = node.arguments[1];
    // With a spread, the props are not all known
    const isComplete = !options || (options.type === "ObjectExpression"
      && options.properties.every((property: any) => property.type === "Property" && !property.computed));
    const given: string[] = isComplete
      ? (options?.properties ?? []).map((property: any) => property.key.name ?? property.key.value)
      : [];
    const origin = imported.get(tag);
    const line = (prop: string) => lineOf(source, new RegExp(`(?<=<${tag}\\b[^<]*?\\s)${escapeRegExp(prop)}(?![\\w-])`))
      ?? lineOf(source, new RegExp(`<${tag}\\b`));

    const library = origin && LIBRARIES.get(origin.from);
    if (library) {
      const own = library.components[origin.name];
      if (!own || OPEN_COMPONENTS.has(origin.name)) return;
      // A preset gives the props it does not read to its root element
      const known = origin.from === PRESETS ? { ...catalog.components.Container, ...own } : own;
      for (const prop of given) {
        if (known[prop] || COMMON_PROPS.has(prop) || prop.startsWith("_") || prop.startsWith("data-")) continue;
        issues.push({
          severity: "warning", file: name, line: line(prop),
          message: `<${tag}> does not know the prop "${prop}".${suggest(prop, [...Object.keys(known), ...COMMON_PROPS])}`,
        });
      }
      return;
    }

    if (!origin?.from.startsWith(".") || !origin.from.endsWith(".ce")) return;
    const target = path.resolve(path.dirname(file), origin.from);
    if (!existsSync(target)) return;
    let declared: ComponentProps | null = null;
    try {
      declared = readComponentProps(readFileSync(target, "utf8"), origin.from);
    } catch {
      // Its own check reports it
    }
    if (!declared) return;
    const names = [...Object.keys(declared.props), ...declared.emits];
    for (const prop of given) {
      // Engine props, such as x, also apply to the root element of a component
      if (names.includes(prop) || COMMON_PROPS.has(prop) || catalog.components.Container[prop]) continue;
      issues.push({
        severity: "warning", file: name, line: line(prop),
        message: `<${tag}> does not declare the prop "${prop}".${suggest(prop, names)}`,
      });
    }
    if (!isComplete) return;
    for (const [prop, { required }] of Object.entries(declared.props)) {
      if (required && !given.includes(prop)) {
        issues.push({
          severity: "error", file: name, line: lineOf(source, new RegExp(`<${tag}\\b`)),
          message: `<${tag}> needs the prop "${prop}".`,
        });
      }
    }
  });
  return issues;
}

function existsImport(file: string, from: string): boolean {
  const target = path.resolve(path.dirname(file), from.split("?")[0]);
  const js = target.replace(/\.js$/, "");
  return ["", ".ts", ".js", ".mjs", ".tsx", ".jsx", ".json", "/index.ts", "/index.js"].some((end) => existsSync(target + end))
    || existsSync(`${js}.ts`);
}

/** Cannot find name, shorthand property without value, assignment to a constant. */
const NAME_ERRORS = new Set([2304, 2552, 18004, 2588]);

/** Uses TypeScript only to resolve names: types are not checked. */
function findUnknownNames(outputs: Map<string, { code: string }>, globals: string[]) {
  if (!outputs.size) return [];
  const options: ts.CompilerOptions = {
    allowJs: true, checkJs: true, noEmit: true, noResolve: true, skipLibCheck: true, types: [],
    target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, lib: ["lib.esnext.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
  };
  const host = ts.createCompilerHost(options);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (file, languageVersion) => {
    const output = outputs.get(file);
    return output ? ts.createSourceFile(file, output.code, languageVersion, true, ts.ScriptKind.JS) : read(file, languageVersion);
  };
  host.fileExists = (file) => outputs.has(file) || ts.sys.fileExists(file);
  const program = ts.createProgram([...outputs.keys()], options, host);

  return [...outputs.keys()].flatMap((file) => {
    const seen = new Set<string>();
    return program.getSemanticDiagnostics(program.getSourceFile(file)).flatMap((diagnostic) => {
      if (!NAME_ERRORS.has(diagnostic.code)) return [];
      const name = diagnostic.file!.text.slice(diagnostic.start!, diagnostic.start! + diagnostic.length!);
      if (seen.has(name) || globals.includes(name)) return [];
      seen.add(name);
      return [{ file, name, message: ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n") }];
    });
  });
}
