/**
 * Writes `src/catalog.generated.json`: what `canvasengine` and its presets
 * export, and the props each of their components accepts, read from the types
 * and, for the presets, from the code too.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import ts from "typescript";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = path.resolve(packageDir, "../core/src/index.ts");
const presetsEntry = path.resolve(packageDir, "../presets/src/index.ts");

const COMPONENTS = [
  "Canvas", "Container", "RenderLayer", "Sprite", "Gif", "Text", "BitmapText", "HTMLText", "Rect", "Circle", "Ellipse", "Triangle", "Graphics", "Svg", "Mesh", "Rope", "Card3D",
  "TilingSprite", "Particles", "NineSliceSprite", "Video", "Viewport", "Capture", "Button", "Joystick", "Navigation", "FocusContainer",
];

const program = ts.createProgram([entry, presetsEntry], {
  target: ts.ScriptTarget.ES2020,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  experimentalDecorators: true,
  // The sources, so that no package has to be built before
  paths: { canvasengine: [entry] },
});
const checker = program.getTypeChecker();
const source = program.getSourceFile(entry)!;
const exportsOf = (file: ts.SourceFile) => checker.getExportsOfModule(checker.getSymbolAtLocation(file)!);
const exported = exportsOf(source);

const resolveAlias = (symbol: ts.Symbol) =>
  symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
const isValue = (symbol: ts.Symbol) => Boolean(resolveAlias(symbol).flags & ts.SymbolFlags.Value);
const valueNames = (symbols: ts.Symbol[]) => symbols.filter(isValue).map((symbol) => symbol.name).sort();

const typeText = (type: ts.Type) => {
  const text = checker
    .typeToString(checker.getNonNullableType(type), source, ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope)
    .replace(/import\("[^"]+"\)\./g, "")
    .replace(/SignalOrPrimitive<(.+)>$/, "$1");
  return text.length > 100 ? `${text.slice(0, 97)}...` : text;
};
const sorted = (props: Record<string, string>) =>
  Object.fromEntries(Object.entries(props).sort(([a], [b]) => a.localeCompare(b)));

const components: Record<string, Record<string, string>> = {};
for (const name of COMPONENTS) {
  const symbol = exported.find((item) => item.name === name);
  if (!symbol) throw new Error(`canvasengine does not export ${name}`);
  const type = checker.getTypeOfSymbolAtLocation(symbol, source);
  const parameter = type.getCallSignatures()[0]?.getParameters()[0];
  if (!parameter) throw new Error(`${name} takes no props`);

  const propsType = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(parameter, source));
  const variants = propsType.isUnion() ? propsType.types : [propsType];
  const props: Record<string, string> = {};
  for (const variant of variants) {
    for (const prop of variant.getProperties()) {
      props[prop.name] ??= typeText(checker.getTypeOfSymbolAtLocation(prop, source));
    }
  }
  components[name] = sorted(props);
}

/** The function behind an exported component, through `export const NightAmbient = NightAmbiant`. */
function functionOf(symbol: ts.Symbol): ts.FunctionLikeDeclaration | undefined {
  const declaration = resolveAlias(symbol).valueDeclaration;
  if (declaration && ts.isFunctionDeclaration(declaration)) return declaration;
  const value = declaration && ts.isVariableDeclaration(declaration) ? declaration.initializer : undefined;
  if (!value) return undefined;
  if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) return value;
  const target = ts.isIdentifier(value) ? checker.getSymbolAtLocation(value) : undefined;
  return target && functionOf(target);
}

const PROPS_READERS = new Set(["useProps", "useReplaceableProps"]);
const presetsDir = path.dirname(presetsEntry);

/**
 * The props of a preset. Many accept `any`, so their types are not enough: the
 * code tells the others, with the defaults, the names taken from the props, the
 * function which prepares them, and the component which receives the rest.
 *
 * @param index - Which parameter of the function holds the props.
 */
function presetProps(component: ts.FunctionLikeDeclaration, index = 0, seen = new Set<ts.Node>()): Record<string, string> {
  const props: Record<string, string> = {};
  const parameter = component.parameters[index];
  if (!parameter || seen.has(component)) return props;
  seen.add(component);

  // The first known type wins: a default says less than a declared type
  const addText = (name: string, text: string) => {
    if (!props[name] || props[name] === "any") props[name] = text;
  };
  const addAll = (others: Record<string, string>) => Object.entries(others).forEach(([name, text]) => addText(name, text));
  const add = (name: string, type?: ts.Type) => {
    const text = type ? typeText(type) : "any";
    addText(name, /^(undefined|null|never|\{\}|never\[\])$/.test(text) ? "any" : text);
  };
  const addPattern = (pattern: ts.BindingName) => {
    if (!ts.isObjectBindingPattern(pattern)) return;
    for (const { propertyName, name, dotDotDotToken } of pattern.elements) {
      const key = propertyName ?? name;
      if (!dotDotDotToken && ts.isIdentifier(key)) add(key.text);
    }
  };

  const parameterType = checker.getNonNullableType(checker.getTypeAtLocation(parameter));
  for (const variant of parameterType.isUnion() ? parameterType.types : [parameterType]) {
    for (const prop of variant.getProperties()) add(prop.name, checker.getTypeOfSymbolAtLocation(prop, parameter));
  }

  const isParameter = (node?: ts.Node): boolean => Boolean(node) && (ts.isIdentifier(node!)
    ? checker.getSymbolAtLocation(node)?.valueDeclaration === parameter
    // const { levels } = options ?? {}
    : ts.isBinaryExpression(node!) && isParameter(node.left));
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const reader = ts.isCallExpression(node.initializer) ? node.initializer.expression.getText() : "";
      if (isParameter(node.initializer) || reader === "useProps") addPattern(node.name);
    }
    if (ts.isPropertyAccessExpression(node) && isParameter(node.expression)) add(node.name.text);
    if (ts.isCallExpression(node)) {
      const [first, second] = node.arguments;
      if (PROPS_READERS.has(node.expression.getText()) && second && ts.isObjectLiteralExpression(second)) {
        for (const property of second.properties) {
          if (ts.isPropertyAssignment(property)) {
            // "rain" is a string among others
            add(property.name.getText(), checker.getBaseTypeOfLiteralType(checker.getTypeAtLocation(property.initializer)));
          }
        }
      }
      // h(Weather, { ...rest }) and Fx({ ...props })
      const [target, given] = node.expression.getText() === "h" ? [first, second] : [node.expression, first];
      if (given && ts.isObjectLiteralExpression(given) && given.properties.some(ts.isSpreadAssignment) && ts.isIdentifier(target)) {
        const symbol = checker.getSymbolAtLocation(target);
        const receiver = presetComponents.find((item) => symbol && resolveAlias(item) === resolveAlias(symbol));
        const inner = receiver && functionOf(receiver);
        if (inner) addAll(presetProps(inner, 0, seen));
      }
      // applyWeatherPreset(options)
      const position = node.arguments.findIndex((argument) => isParameter(argument));
      if (position >= 0 && ts.isIdentifier(node.expression) && !PROPS_READERS.has(node.expression.text)) {
        const symbol = checker.getSymbolAtLocation(node.expression);
        const helper = symbol && functionOf(symbol);
        if (helper?.getSourceFile().fileName.startsWith(presetsDir)) addAll(presetProps(helper, position, seen));
      }
    }
    ts.forEachChild(node, visit);
  };
  if (component.body) visit(component.body);
  return props;
}

const presetExports = exportsOf(program.getSourceFile(presetsEntry)!);
// Weather, but not createGroundMask, WEATHER_PRESETS nor a class
const presetComponents = presetExports.filter((symbol) => /^[A-Z][a-z]/.test(symbol.name) && isValue(symbol) && functionOf(symbol));

const catalog = {
  exports: valueNames(exported),
  components,
  presets: {
    exports: valueNames(presetExports),
    components: Object.fromEntries(presetComponents
      .map((symbol) => [symbol.name, sorted(presetProps(functionOf(symbol)!))] as const)
      .sort(([a], [b]) => a.localeCompare(b))),
  },
};
writeFileSync(path.join(packageDir, "src/catalog.generated.json"), `${JSON.stringify(catalog, null, 1)}\n`);
console.log(`${catalog.exports.length} exports, ${COMPONENTS.length} components, ${presetComponents.length} presets`);
