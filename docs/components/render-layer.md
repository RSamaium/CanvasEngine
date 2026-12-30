# RenderLayer Component

Use `RenderLayer` to draw some elements above others without moving them to another parent: the name of a hero above the roofs, a health bar above the trees, a selection frame above everything.

## Minimal example

```html
<Viewport worldWidth={2000} worldHeight={2000}>
  <Container x={hero.x} y={hero.y}>
    <Sprite image="hero.png" />
    <Text text="Alex" y={-40} layer="labels" />
  </Container>

  <Sprite image="roof.png" />

  <RenderLayer name="labels" />
</Viewport>
```

The name still follows the hero: it keeps the position, scale and opacity of its parent. Only the moment when it is drawn changes: here, after the roof.

## Properties

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `name` | `string` | required | Name to give to the `layer` prop of the elements |
| `sortableChildren` | `boolean` | `false` | Sorts the elements of the layer by `zIndex`. Otherwise, the last one to come is in front |
| `visible` | `boolean` | `true` | Hides all the elements of the layer |
| `zIndex` | `number` | `0` | Place of the layer itself, when its parent has `sortableChildren` |

## The `layer` prop

Any element accepts `layer`, as a value or a signal:

```html
<Text text="Alex" layer={selected() ? 'front' : 'labels'} />
```

- The order does not matter: the layer can be declared before or after the elements, in another component too.
- With `undefined`, or while no layer has this name, the element is drawn at its usual place.
- The children of the element come with it.

## Limits

- The layer and its elements must be in the **same `Viewport`**, or all of them outside it. Otherwise, they do not have the same camera and they are drawn at the wrong place. A message in the console says so. It is the same for a cached container.
- A mask, a filter or a `clip` on the **parent** of the element does not apply to it anymore.
- Pointer events still follow the order of the tree, not the order of the layers.
- A name belongs to one layer of the canvas.
