import type { Inspector, NodeInfo } from "./inspect";
import { toPlain } from "./values";

type Snapshot = { nodes: Map<string, { label: string; info: NodeInfo }>; state: Record<string, any> };

const MAX_CHANGES = 30;

export function takeSnapshot(inspector: Inspector, state: Record<string, any>): Snapshot {
  return {
    nodes: new Map(inspector.nodes().map(({ node }) => {
      const info = inspector.info(node);
      return [info.ref, { label: inspector.label(node), info }];
    })),
    state,
  };
}

/** Lists what differs between two moments of the game, one line per element. */
export function describeChanges(before: Snapshot, after: Snapshot): string[] {
  const lines: string[] = [];
  const names = new Set([...Object.keys(before.state), ...Object.keys(after.state)]);
  for (const name of names) {
    const from = JSON.stringify(before.state[name]);
    const to = JSON.stringify(after.state[name]);
    if (from !== to) lines.push(`state.${name}: ${from} -> ${to}`);
  }

  for (const [ref, { label, info }] of after.nodes) {
    const previous = before.nodes.get(ref)?.info;
    if (!previous) {
      lines.push(`${label}: added`);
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
    if (parts.length) lines.push(`${label}: ${parts.join(", ")}`);
  }
  for (const [ref, { label }] of before.nodes) {
    if (!after.nodes.has(ref)) lines.push(`${label}: removed`);
  }

  if (lines.length <= MAX_CHANGES) return lines;
  return [...lines.slice(0, MAX_CHANGES), `... ${lines.length - MAX_CHANGES} more changes`];
}
