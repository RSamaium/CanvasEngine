/**
 * Writes `src/catalog.generated.json`: what `canvasengine` exports and the
 * props each of its components accepts, read from the types of the engine.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import ts from "typescript";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = path.resolve(packageDir, "../core/src/index.ts");

const COMPONENTS = [
  "Canvas", "Container", "RenderLayer", "Sprite", "Gif", "Text", "BitmapText", "HTMLText", "Rect", "Circle", "Ellipse", "Triangle", "Graphics", "Svg", "Mesh", "Rope", "Card3D",
  "TilingSprite", "Particles", "NineSliceSprite", "Video", "Viewport", "Capture", "Button", "Joystick", "Navigation", "FocusContainer",
];

const program = ts.createProgram([entry], {
  target: ts.ScriptTarget.ES2020,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  experimentalDecorators: true,
});
const checker = program.getTypeChecker();
const source = program.getSourceFile(entry)!;
const exported = checker.getExportsOfModule(checker.getSymbolAtLocation(source)!);

const isValue = (symbol: ts.Symbol) => {
  const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  return Boolean(target.flags & ts.SymbolFlags.Value);
};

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
      const propType = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(prop, source));
      const text = checker
        .typeToString(propType, source, ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope)
        .replace(/import\("[^"]+"\)\./g, "")
        .replace(/SignalOrPrimitive<(.+)>$/, "$1");
      props[prop.name] ??= text.length > 100 ? `${text.slice(0, 97)}...` : text;
    }
  }
  components[name] = Object.fromEntries(Object.entries(props).sort(([a], [b]) => a.localeCompare(b)));
}

const catalog = {
  exports: exported.filter(isValue).map((symbol) => symbol.name).sort(),
  components,
};
writeFileSync(path.join(packageDir, "src/catalog.generated.json"), `${JSON.stringify(catalog, null, 1)}\n`);
console.log(`${catalog.exports.length} exports, ${COMPONENTS.length} components`);
