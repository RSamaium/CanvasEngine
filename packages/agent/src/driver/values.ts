/** A signal is a function that carries an observable. */
export const isSignal = (value: any): boolean =>
  typeof value === "function" && Boolean(value.observable);

export const readValue = (value: any): any => (isSignal(value) ? value() : value);

const round = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Turns any value of a game into plain JSON: signals are read, and what
 * cannot be written (functions, class instances, cycles) is named instead.
 */
export function toPlain(input: any, depth = 4, seen: any[] = []): any {
  let value: any;
  try {
    value = readValue(input);
  } catch (error) {
    return `[Error: ${(error as Error).message}]`;
  }
  if (typeof value === "number") return Number.isFinite(value) ? round(value) : String(value);
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (value === undefined) return undefined;
  if (typeof value === "function") return `[Function${value.name ? ` ${value.name}` : ""}]`;
  if (typeof value !== "object") return String(value);
  if (seen.includes(value)) return "[Circular]";

  const next = [...seen, value];
  const isList = Array.isArray(value);
  const prototype = Object.getPrototypeOf(value);
  if (!isList && prototype !== Object.prototype && prototype !== null) {
    return `[${value.constructor?.name ?? "Object"}]`;
  }
  if (depth === 0) return isList ? `[Array ${value.length}]` : "[Object]";
  if (isList) {
    const items = value.slice(0, 50).map((item: any) => toPlain(item, depth - 1, next) ?? null);
    return value.length > 50 ? [...items, `... ${value.length - 50} more`] : items;
  }
  return Object.fromEntries(
    Object.entries(value).slice(0, 50).map(([key, item]) => [key, toPlain(item, depth - 1, next)]),
  );
}
