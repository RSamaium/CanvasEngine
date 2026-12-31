import { round, type Inspector } from "./inspect";
import { toPlain } from "./values";

/** The lowest and the highest value of a number while the time moved. */
export interface Range {
  min: number;
  max: number;
}

type Ranges = Map<string, Range>;

const NUMBERS: Record<string, (node: any) => number> = {
  x: (node) => node.x,
  y: (node) => node.y,
  rotation: (node) => node.rotation,
  alpha: (node) => node.alpha,
  "scale.x": (node) => node.scale.x,
  "scale.y": (node) => node.scale.y,
};

function widen(ranges: Ranges, name: string, value: number) {
  if (!Number.isFinite(value)) return;
  const range = ranges.get(name);
  if (!range) {
    ranges.set(name, { min: value, max: value });
  } else {
    range.min = Math.min(range.min, value);
    range.max = Math.max(range.max, value);
  }
}

/**
 * Looks at the scene on each frame, for what the start and the end do not
 * show: a jump that comes back to the ground, a bullet that came and went.
 */
export class Watcher {
  /** Elements met, by ref. */
  readonly nodes = new Map<string, { label: string; tag: string; isNamed: boolean; ranges: Ranges }>();
  readonly state: Ranges = new Map();
  private numbers: string[] | null = null;

  /** @param readState - Reads one value shared with `expose()`. */
  constructor(private inspector: Inspector, private stateNames: () => string[], private readState: (name: string) => unknown) {}

  look() {
    // Only the numbers are followed, so a function that returns a long list is called once
    const names = this.numbers ?? this.stateNames();
    this.numbers = names.filter((name) => {
      const value = this.readState(name);
      if (typeof value !== "number") return false;
      widen(this.state, name, toPlain(value));
      return true;
    });

    for (const { node } of this.inspector.nodes()) {
      const ref = this.inspector.ref(node);
      let seen = this.nodes.get(ref);
      if (!seen) {
        // Kept now: an element that was removed has no name any more
        const isNamed = this.inspector.id(node) !== undefined;
        seen = { label: this.inspector.label(node), tag: this.inspector.tag(node), isNamed, ranges: new Map() };
        this.nodes.set(ref, seen);
      }
      for (const name in NUMBERS) widen(seen.ranges, name, round(NUMBERS[name](node)));
    }
  }
}
