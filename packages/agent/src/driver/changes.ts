import type { Inspector, NodeInfo } from "./inspect";
import { toPlain } from "./values";

type Snapshot = { nodes: Map<string, { label: string; info: NodeInfo }>; state: Record<string, any> };

const MAX_CHANGES = 30;

/** What is read first, and thus kept when there are too many changes. */
const enum Rank { State, NamedPresence, Named, Presence, Other }

export function takeSnapshot(inspector: Inspector, state: Record<string, any>): Snapshot {
  return {
    nodes: new Map(inspector.nodes().map(({ node }) => {
      const info = inspector.info(node);
      return [info.ref, { label: inspector.label(node), info }];
    })),
    state,
  };
}

/**
 * Lists what differs between two moments of the game, one line per element.
 * The state comes first, then the elements with an id, then the others:
 * the particles of an explosion must not hide that the boss is gone.
 */
export function describeChanges(before: Snapshot, after: Snapshot): string[] {
  const changes: Array<{ rank: Rank; line: string }> = [];
  const isNamed = (info: NodeInfo) => info.id !== undefined;
  const presence = (info: NodeInfo) => (isNamed(info) ? Rank.NamedPresence : Rank.Presence);
  const names = new Set([...Object.keys(before.state), ...Object.keys(after.state)]);
  for (const name of names) {
    const from = JSON.stringify(before.state[name]);
    const to = JSON.stringify(after.state[name]);
    if (from !== to) changes.push({ rank: Rank.State, line: `state.${name}: ${from} -> ${to}` });
  }

  for (const [ref, { label, info }] of after.nodes) {
    const previous = before.nodes.get(ref)?.info;
    if (!previous) {
      changes.push({ rank: presence(info), line: `${label}: added` });
      continue;
    }
    const parts: string[] = [];
    const compare = (name: string, from: any, to: any) => {
      if (!Object.is(from, to)) parts.push(`${name} ${JSON.stringify(toPlain(from))} -> ${JSON.stringify(toPlain(to))}`);
    };
    for (const key of ["x", "y", "rotation", "alpha", "visible", "onScreen", "text"] as const) {
      compare(key, previous[key], info[key]);
    }
    compare("scale.x", previous.scale.x, info.scale.x);
    compare("scale.y", previous.scale.y, info.scale.y);
    compare("width", previous.box.width, info.box.width);
    compare("height", previous.box.height, info.box.height);
    if (parts.length) changes.push({ rank: isNamed(info) ? Rank.Named : Rank.Other, line: `${label}: ${parts.join(", ")}` });
  }
  for (const [ref, { label, info }] of before.nodes) {
    if (!after.nodes.has(ref)) changes.push({ rank: presence(info), line: `${label}: removed` });
  }

  // The sort is stable: elements of the same rank stay in display order
  const lines = changes.sort((a, b) => a.rank - b.rank).map(({ line }) => line);
  if (lines.length <= MAX_CHANGES) return lines;
  return [...lines.slice(0, MAX_CHANGES), `... ${lines.length - MAX_CHANGES} more changes`];
}
