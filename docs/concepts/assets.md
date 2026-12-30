# Loading Assets

An element loads its own files: `<Sprite image="hero.png" />` appears when `hero.png` is there. Use `useAssets` to load everything a scene needs **before** showing it, with a progress bar. Use `preloadAssets` to prepare the next scene while the player is in this one.

## Load a scene

```html
@if (forest.ready) {
  <Forest />
} @else {
  <Text text={label} />
}

<script>
  import { computed, useAssets } from 'canvasengine'

  const forest = useAssets({
    map: 'forest.webp',
    hero: 'characters/hero.png',
    music: 'forest.mp3',
  })
  const label = computed(() => `Loading ${Math.round(forest.progress() * 100)}%`)
</script>
```

Then `<Sprite image="forest.webp" />` and the `sound` directive with `forest.mp3` find their file already loaded: use the same path.

| Value | Type | Description |
|-------|------|-------------|
| `ready` | signal, `boolean` | `true` when everything is loaded, or has failed |
| `progress` | signal, `number` | From 0 to 1 |
| `failed` | signal, `string[]` | The files which could not be loaded |
| `assets` | object | What was loaded, with your names. Read it when `ready` is true |
| `loaded` | `Promise` | Gives `assets` when `ready` becomes true |

If everything is already loaded, `ready` is true from the start: there is no loading screen for a single frame.

### A missing file

A file which fails does not block the game: `ready` still becomes true, the file is in `failed`, and an error is in the console. You decide what to do:

```html
@if (forest.failed().length) {
  <Text text="Some images are missing. Check your connection." />
}
```

### Use the loaded files

`assets` has a PixiJS texture for an image, a `Howl` for a sound, the content for a JSON file:

```js
const { map, dialogues } = await useAssets({ map: 'forest.webp', dialogues: 'forest.json' }).loaded
```

A name can have several files: `tiles: ['grass.png', 'water.png']` gives a list in the same order.

## Prepare the next scene

```js
import { preloadAssets } from 'canvasengine'

// The player is in the forest, and the cave is next
preloadAssets({ map: 'cave.webp', music: 'cave.mp3' })
```

The files are loaded one at a time, and they wait while a `useAssets` is loading: the player never waits for them. When the scene opens, its `useAssets` with the same paths finds them.

`preloadAssets` also accepts a simple list: `preloadAssets(['cave.webp', 'cave.mp3'])`. It returns a promise, resolved when all of them are done. A file which fails only gives a warning, and will be asked again by the scene.

## Kinds of files

- Images: `png`, `jpg`, `webp`, `avif`, `gif` (first image), `svg`
- PixiJS spritesheets and other `json`, `txt`
- Fonts: `woff2`, `woff`, `ttf`, `otf`, and bitmap fonts `fnt`
- Videos: `mp4`, `webm`
- Sounds: `mp3`, `ogg`, `opus`, `wav`, `m4a`, `aac`, `flac`

The files stay in memory. To free the ones of a scene which will not come back, use `Assets.unload('forest.webp')` of PixiJS, once no element shows them.

To download the **code** of a scene later, see [Lazy Loading](/concepts/lazy-loading).
