import type { Inspector, NodeInfo } from "./inspect";
import { toPlain } from "./values";
import type { Range, Watcher } from "./watch";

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
 *
 * @param seen - What happened between the two moments, frame by frame.
 */
export function describeChanges(before: Snapshot, after: Snapshot, seen?: Pick<Watcher, "nodes" | "state">): string[] {
  const changes: Array<{ rank: Rank; line: string }> = [];
  const isNamed = (info: NodeInfo) => info.id !== undefined;
  const presence = (info: NodeInfo) => (isNamed(info) ? Rank.NamedPresence : Rank.Presence);
  const names = new Set([...Object.keys(before.state), ...Object.keys(after.state)]);
  for (const name of names) {
    const from = JSON.stringify(before.state[name]);
    const to = JSON.stringify(after.state[name]);
    const extremes = describeExtremes(before.state[name], after.state[name], seen?.state.get(name));
    if (from !== to || extremes) changes.push({ rank: Rank.State, line: `state.${name}: ${from} -> ${to}${extremes}` });
  }

  for (const [ref, { label, info }] of after.nodes) {
    const previous = before.nodes.get(ref)?.info;
    if (!previous) {
      changes.push({ rank: presence(info), line: `${label}: added` });
      continue;
    }
    const parts: string[] = [];
    const ranges = seen?.nodes.get(ref)?.ranges;
    const compare = (name: string, from: any, to: any) => {
      const extremes = describeExtremes(from, to, ranges?.get(name));
      if (Object.is(from, to) && !extremes) return;
      parts.push(`${name} ${JSON.stringify(toPlain(from))} -> ${JSON.stringify(toPlain(to))}${extremes}`);
    };
    for (const key of ["x", "y", "rotation", "alpha", "visible", "onScreen", "text"] as const) {
      compare(key, previous[key], info[key]);
    }
    compare("scale.x", previous.scale.x, info.scale.x);
    compare("scale.y", previous.scale.y, info.scale.y);
    compare("width", previous.box.width, info.box.width);
    compare("height", previous.box.height, info.box.height);
    if (info.camera) {
      for (const key of ["x", "y", "zoom"] as const) compare(`camera.${key}`, previous.camera?.[key], info.camera[key]);
    }
    if (parts.length) changes.push({ rank: isNamed(info) ? Rank.Named : Rank.Other, line: `${label}: ${parts.join(", ")}` });
  }
  for (const [ref, { label, info }] of before.nodes) {
    if (!after.nodes.has(ref)) changes.push({ rank: presence(info), line: `${label}: removed` });
  }

  const passing = new Map<string, number>();
  for (const [ref, { label, tag, isNamed }] of seen?.nodes ?? []) {
    if (before.nodes.has(ref) || after.nodes.has(ref)) continue;
    if (isNamed) changes.push({ rank: Rank.NamedPresence, line: `${label}: added then removed` });
    else passing.set(tag, (passing.get(tag) ?? 0) + 1);
  }
  // Particles come by hundreds: one line for all of them
  for (const [tag, count] of passing) changes.push({ rank: Rank.Presence, line: `${count} ${tag}: added then removed` });

  // The sort is stable: elements of the same rank stay in display order
  const lines = changes.sort((a, b) => a.rank - b.rank).map(({ line }) => line);
  if (lines.length <= MAX_CHANGES) return lines;
  return [...lines.slice(0, MAX_CHANGES), `... ${lines.length - MAX_CHANGES} more changes`];
}

/** The lowest and the highest value, when the start and the end do not already show them. */
function describeExtremes(from: unknown, to: unknown, range?: Range): string {
  if (!range || typeof from !== "number" || typeof to !== "number") return "";
  const parts = [
    ...(range.min < Math.min(from, to) ? [`min ${range.min}`] : []),
    ...(range.max > Math.max(from, to) ? [`max ${range.max}`] : []),
  ];
  return parts.length ? ` (${parts.join(", ")})` : "";
}
