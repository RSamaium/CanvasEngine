export interface LogEntry {
  level: "error" | "warn" | "log";
  message: string;
  /** How many times in a row it was logged. */
  count: number;
}

const MAX_ENTRIES = 500;
const MAX_LENGTH = 2000;

const toText = (value: unknown): string => {
  if (value instanceof Error) {
    const stack = value.stack ?? "";
    const text = stack.includes(value.message) ? stack : `${value.name}: ${value.message}\n${stack}`;
    const cause = value.cause ? `\nCaused by: ${toText(value.cause)}` : "";
    return text.split("\n").slice(0, 6).join("\n") + cause;
  }
  if (typeof value === "string") return value;
  if (typeof value === "function") return `[Function ${value.name}]`;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
};

/** Keeps the errors and the console output of the page. */
export class Logs {
  private entries: LogEntry[] = [];
  private unread: LogEntry[] = [];
  private installed = false;

  install() {
    if (this.installed) return;
    this.installed = true;

    for (const level of ["error", "warn", "log"] as const) {
      const original = console[level].bind(console);
      console[level] = (...args: unknown[]) => {
        this.add(level, args.map(toText).join(" "));
        original(...args);
      };
    }

    // On capture: an image or a script that fails to load does not bubble
    globalThis.addEventListener?.("error", (event: any) => {
      const element = event.target;
      if (event.error !== undefined || event.message) {
        this.add("error", event.error ? toText(event.error) : event.message);
      } else if (element?.src || element?.href) {
        this.add("error", `Failed to load ${element.src || element.href}`);
      }
    }, true);
    globalThis.addEventListener?.("unhandledrejection", (event: any) => {
      this.add("error", `Unhandled promise rejection: ${toText(event.reason)}`);
    });
  }

  add(level: LogEntry["level"], text: string) {
    const message = text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH)}...` : text;
    const last = this.entries[this.entries.length - 1];
    if (last?.level === level && last.message === message) {
      last.count++;
    } else {
      this.entries.push({ level, message, count: 1 });
      if (this.entries.length > MAX_ENTRIES) this.entries.shift();
    }

    if (level === "log") return;
    const seen = this.unread.find((entry) => entry.message === message);
    if (seen) seen.count++;
    else if (this.unread.length < 50) this.unread.push({ level, message, count: 1 });
  }

  all(level?: LogEntry["level"], limit = 50): LogEntry[] {
    return this.entries.filter((entry) => !level || entry.level === level).slice(-limit);
  }

  /** Errors and warnings that no call has returned yet. */
  takeUnread(): LogEntry[] {
    const entries = this.unread;
    this.unread = [];
    return entries;
  }

  get errorCount(): number {
    return this.entries.filter((entry) => entry.level === "error").length;
  }
}
