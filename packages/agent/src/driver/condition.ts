import type { Inspector, NodeInfo } from "./inspect";
import { isSignal, readValue, toPlain } from "./values";

/** `scale.x` comes before `x`, which ends like it. */
const PROPERTIES: Record<string, (info: NodeInfo) => unknown> = {
  "scale.x": (info) => info.scale.x,
  "scale.y": (info) => info.scale.y,
  x: (info) => info.x,
  y: (info) => info.y,
  width: (info) => info.box.width,
  height: (info) => info.box.height,
  rotation: (info) => info.rotation,
  alpha: (info) => info.alpha,
  text: (info) => info.text,
  visible: (info) => info.visible,
  onScreen: (info) => info.onScreen,
};

/** Lists and objects are compared by what they hold. */
const isSame = (value: unknown, expected: unknown) =>
  value === expected || (typeof value === "object" && JSON.stringify(value) === JSON.stringify(expected));

const COMPARISONS: Record<string, (value: any, expected: any) => boolean> = {
  ">=": (value, expected) => value >= expected,
  "<=": (value, expected) => value <= expected,
  ">": (value, expected) => value > expected,
  "<": (value, expected) => value < expected,
  "==": isSame,
  "!=": (value, expected) => !isSame(value, expected),
};

const HELP = 'Write for example "state.score > 3", "#hero.x >= 400", "#hero.visible == false", "#boss exists", "#boss gone" or "state.lives changes".';

/** Reads a value shared with `expose()`, or what is inside: `player.hp`. */
export function readShared(state: Record<string, any>, path: string): unknown {
  const [name, ...keys] = Object.hasOwn(state, path) ? [path] : path.split(".");
  const shared = state[name];
  let value = typeof shared === "function" && !isSignal(shared) ? shared() : readValue(shared);
  for (const key of keys) value = readValue(value?.[key]);
  return value;
}

type Check = { isMet(): boolean; explain(): string };

/** What a game must reach, written as a short text: `state.score > 3`, `#boss gone`. */
export class Condition {
  private check: Check;

  constructor(readonly text: string, private inspector: Inspector, private state: Record<string, any>) {
    this.check = this.parse(text.trim());
  }

  isMet(): boolean {
    return this.check.isMet();
  }

  /** Why it is not met, to tell a value that is too low from a wrong name. */
  explain(verdict = "was not reached"): string {
    return `"${this.text}" ${verdict}: ${this.check.explain()}`;
  }

  private parse(text: string): Check {
    const comparison = /^(.+?)\s*(>=|<=|==|!=|=|>|<)\s*(.+)$/.exec(text);
    const compared = comparison && this.reader(comparison[1]);
    if (compared) return this.compare(compared, comparison[2] === "=" ? "==" : comparison[2], comparison[3]);

    const event = /^(.+?)\s+(exists|gone|changes)$/.exec(text);
    if (!event) throw new Error(`Unknown condition "${text}". ${HELP}`);
    const [, subject, verb] = event;
    if (verb === "changes") {
      const reader = this.reader(subject);
      if (!reader) throw new Error(`"${subject}" is not a value that can change. ${HELP}`);
      const first = JSON.stringify(reader.read());
      return {
        isMet: () => JSON.stringify(reader.read()) !== first,
        explain: () => reader.missing() ?? `it is still ${first}.`,
      };
    }

    const isThere = () => this.inspector.find(subject).length > 0;
    if (verb === "exists") return { isMet: isThere, explain: () => this.whyMissing(subject) };
    // Without this, a wrong name would be gone since the start
    if (!isThere() && !this.inspector.hasMet(subject)) throw new Error(this.whyMissing(subject));
    return { isMet: () => !isThere(), explain: () => "it is still in the scene." };
  }

  private compare(reader: { read(): unknown; missing(): string | null }, operator: string, text: string): Check {
    const expected = parseValue(text);
    if (/[<>]/.test(operator) && typeof expected !== "number") {
      throw new Error(`"${operator}" compares with a number, not with ${text}. ${HELP}`);
    }
    const isMet = () => {
      const value = reader.read();
      if (value === undefined) return false;
      if (/[<>]/.test(operator) && typeof value !== "number") return false;
      // The text "3" is what is read on the screen, whatever the quotes of the condition
      return COMPARISONS[operator](value, typeof value === "string" ? String(expected) : expected);
    };
    return { isMet, explain: () => reader.missing() ?? `it is ${JSON.stringify(reader.read())}.` };
  }

  /** `state.score` or `#hero.x`, and `null` for the rest. */
  private reader(subject: string): { read(): unknown; missing(): string | null } | null {
    if (subject.startsWith("state.")) {
      const path = subject.slice("state.".length);
      const [name] = path.split(".");
      return {
        read: () => {
          try {
            return toPlain(readShared(this.state, path));
          } catch (error) {
            return `[Error: ${(error as Error).message}]`;
          }
        },
        missing: () => Object.hasOwn(this.state, name) || Object.hasOwn(this.state, path)
          ? null
          : `the game does not expose "${name}". Exposed: ${Object.keys(this.state).join(", ") || "none"}.`,
      };
    }

    const property = Object.keys(PROPERTIES).find((item) => subject.endsWith(`.${item}`));
    if (!property) return null;
    const selector = subject.slice(0, -property.length - 1);
    // A wrong selector is refused now, and not after all the frames
    this.inspector.find(selector);
    return {
      read: () => {
        const matches = this.inspector.find(selector);
        // The element may come later. Several are refused, with their names.
        return matches.length ? PROPERTIES[property](this.inspector.info(this.inspector.findOne(selector))) : undefined;
      },
      missing: () => (this.inspector.find(selector).length ? null : this.whyMissing(selector)),
    };
  }

  private whyMissing(selector: string): string {
    try {
      this.inspector.findOne(selector);
      return "";
    } catch (error) {
      return (error as Error).message;
    }
  }
}

/** A number, true, false, null, a text between quotes, or a text as it is. */
function parseValue(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text.replace(/^'(.*)'$/, "$1");
  }
}
