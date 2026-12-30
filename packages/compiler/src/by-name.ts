import * as ts from "typescript";

/** The components which the presets register for themselves: a game can only create them by their name. */
export const PRESET_NAMES = new Set(["CompositeTileLayer", "RainTextureLayer", "RainImpactLayer", "WeatherParticleLayer", "WeatherLightningLayer", "WeatherRoot"]);

export interface ComponentsByName {
  /** The module creates a component by a name which it does not register itself */
  core: boolean;
  /** The module creates a component of the presets by its name, or imports the presets only to register them */
  presets: boolean;
}

/**
 * Tells which components a module creates by their name, with `createComponent` of CanvasEngine.
 *
 * A component registers itself when it is imported, so the bundler would remove the ones which are only named.
 */
export function componentsByName(code: string): ComponentsByName {
  const found = { core: false, presets: false };
  const mayCreate = code.includes("createComponent") && code.includes("canvasengine");
  if (!mayCreate && !/import\s*["']@canvasengine\/presets["']/.test(code)) return found;

  const { file, symbolOf } = parse(code);
  /** `createComponent` and `registerComponent` in this module, and what `* as` gives */
  const create = new Set<ts.Symbol>(), register = new Set<ts.Symbol>(), namespaces = new Set<ts.Symbol>();
  const registered = new Set<string>(), created = new Set<string>(), strings = new Set<string>();
  let isUnknown = false;
  const add = (symbols: Set<ts.Symbol>, name: ts.Node) => {
    const symbol = symbolOf(name);
    if (symbol) symbols.add(symbol);
  };

  for (const statement of file.statements) {
    const isImport = ts.isImportDeclaration(statement);
    if (!isImport && !ts.isExportDeclaration(statement)) continue;
    const source = statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier) ? statement.moduleSpecifier.text : "";
    if (isImport && !statement.importClause && source === "@canvasengine/presets") found.presets = true;
    if (source !== "canvasengine") continue;
    const bindings = isImport ? statement.importClause?.namedBindings : statement.exportClause;
    if (!bindings) continue;
    if (ts.isNamespaceImport(bindings)) add(namespaces, bindings.name);
    else if (ts.isNamedImports(bindings) || ts.isNamedExports(bindings)) {
      for (const { name, propertyName } of bindings.elements) {
        const imported = (propertyName ?? name).text;
        // Given to another module, which can use any name
        if (imported === "createComponent" && !isImport) isUnknown = true;
        if (imported === "createComponent") add(create, name);
        if (imported === "registerComponent") add(register, name);
      }
    }
  }

  const isOneOf = (node: ts.Node, symbols: Set<ts.Symbol>) => {
    const symbol = symbols.size && ts.isIdentifier(node) ? symbolOf(node) : undefined;
    return !!symbol && symbols.has(symbol);
  };
  const isFrom = (node: ts.Node, symbols: Set<ts.Symbol>, member: string) =>
    isOneOf(node, symbols) ||
    (ts.isPropertyAccessExpression(node) && node.name.text === member && isOneOf(node.expression, namespaces));

  /** The values a name can have, when they are written in the module: a string, a constant, or `for (const name of ["a", "b"])` */
  const namesOf = (node: ts.Node): string[] | undefined => {
    if (ts.isStringLiteralLike(node)) return [node.text];
    if (ts.isArrayLiteralExpression(node)) {
      return node.elements.every(ts.isStringLiteralLike) ? node.elements.map((element) => (element as ts.StringLiteral).text) : undefined;
    }
    const variable = ts.isIdentifier(node) ? symbolOf(node)?.valueDeclaration : undefined;
    if (!variable || !ts.isVariableDeclaration(variable) || !(variable.parent.flags & ts.NodeFlags.Const)) return;
    const loop = variable.parent.parent;
    // An array in a constant could be changed later: only the one written in the loop is known
    if (ts.isForOfStatement(loop)) return ts.isArrayLiteralExpression(loop.expression) ? namesOf(loop.expression) : undefined;
    return variable.initializer && ts.isStringLiteralLike(variable.initializer) ? [variable.initializer.text] : undefined;
  };

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) && node.moduleSpecifier) return;
    if (ts.isStringLiteralLike(node)) strings.add(node.text);
    if (ts.isCallExpression(node)) {
      const [name] = node.arguments;
      const text = name && ts.isStringLiteralLike(name) ? name.text : undefined;
      if (isFrom(node.expression, register, "registerComponent")) {
        if (text !== undefined) registered.add(text);
      } else if (isFrom(node.expression, create, "createComponent")) {
        const names = name && namesOf(name);
        if (names) names.forEach((value) => created.add(value));
        else isUnknown = true;
        node.arguments.forEach(visit);
        return;
      } else if (node.expression.kind === ts.SyntaxKind.ImportKeyword && text === "canvasengine" && mayCreate) {
        isUnknown = true;
      }
    } else if (isFrom(node, create, "createComponent")) {
      isUnknown = true;
    }
    ts.forEachChild(node, visit);
  };
  file.statements.forEach(visit);

  const missing = [...created].filter((name) => !registered.has(name));
  found.core = isUnknown || missing.some((name) => !PRESET_NAMES.has(name));
  found.presets ||= missing.some((name) => PRESET_NAMES.has(name)) ||
    (isUnknown && [...strings].some((name) => PRESET_NAMES.has(name) && !registered.has(name)));
  return found;
}

/** Reads a module, and tells what each of its names refers to: minified code gives the same name to several variables. */
function parse(code: string) {
  const fileName = "/module.js";
  const file = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const checker = ts.createProgram([fileName], { allowJs: true, noLib: true, noResolve: true, types: [], target: ts.ScriptTarget.Latest }, {
    getSourceFile: (name) => (name === fileName ? file : undefined),
    getDefaultLibFileName: () => "",
    writeFile: () => {},
    getCurrentDirectory: () => "/",
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
    fileExists: (name) => name === fileName,
    readFile: () => undefined,
  }).getTypeChecker();
  const symbolOf = (node: ts.Node): ts.Symbol | undefined => {
    const { parent } = node;
    if (ts.isShorthandPropertyAssignment(parent)) return checker.getShorthandAssignmentValueSymbol(parent);
    if (ts.isExportSpecifier(parent)) return checker.getExportSpecifierLocalTargetSymbol(parent);
    return checker.getSymbolAtLocation(node);
  };
  return { file, symbolOf };
}

/** Keeps in the game the components which a module creates by their name. */
export function keepComponentsByName(code: string): string {
  const { core, presets } = componentsByName(code);
  let kept = code;
  // A library built with this plugin already has these lines, and the game which uses it goes through the plugin again
  if (core && !code.includes("__ceRegisterAll")) kept += `\nimport { registerAllComponents as __ceRegisterAll } from "canvasengine";\n__ceRegisterAll();\n`;
  // The presets can be older than this plugin, and not have the function
  if (presets && !code.includes("__cePresets")) kept += `\nimport * as __cePresets from "@canvasengine/presets";\n__cePresets.registerAllPresets?.();\n`;
  return kept;
}
