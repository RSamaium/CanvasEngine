import type { Container, RenderLayer } from "pixi.js";

/** A layer of a canvas, known by its name: it can be used before it is mounted. */
interface LayerEntry {
  layer: RenderLayer | null;
  members: Set<Container>;
}

const registries = new WeakMap<object, Map<string, LayerEntry>>();

const entryOf = (context: object, name: string): LayerEntry => {
  let registry = registries.get(context);
  if (!registry) registries.set(context, (registry = new Map()));
  let entry = registry.get(name);
  if (!entry) registry.set(name, (entry = { layer: null, members: new Set() }));
  return entry;
};

const dropIfEmpty = (context: object, name: string, entry: LayerEntry) => {
  if (!entry.layer && !entry.members.size) registries.get(context)?.delete(name);
};

/** Draws `object` in the layer of this name, now or when the layer is mounted. */
export function joinRenderLayer(context: object, name: string, object: Container) {
  const { layer, members } = entryOf(context, name);
  members.add(object);
  // An object out of the scene is attached when it comes back (`added`)
  if (object.parent) layer?.attach(object);
}

/** `object` is drawn at its own place again. */
export function leaveRenderLayer(context: object, name: string, object: Container) {
  const entry = entryOf(context, name);
  entry.members.delete(object);
  entry.layer?.detach(object);
  dropIfEmpty(context, name, entry);
}

/** Gives its Pixi layer to a name. Returns false when the name is already taken. */
export function openRenderLayer(context: object, name: string, layer: RenderLayer): boolean {
  const entry = entryOf(context, name);
  if (entry.layer) return entry.layer === layer;
  entry.layer = layer;
  for (const member of entry.members) if (member.parent) layer.attach(member);
  return true;
}

export function closeRenderLayer(context: object, name: string, layer: RenderLayer) {
  const entry = entryOf(context, name);
  if (entry.layer === layer) {
    entry.layer = null;
    layer.detachAll();
  }
  dropIfEmpty(context, name, entry);
}
