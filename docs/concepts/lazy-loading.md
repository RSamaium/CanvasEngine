# Lazy Loading

`lazy()` creates a component whose code is downloaded the first time it is shown. Use it for the parts of a game that are not needed at startup: a map, a battle scene, an editor.

## Basic Usage

```html
<Canvas>
  <Rect width="80" height="30" color="#3366ff" click={open} />
  @if (showMap) {
    <GameMap level={3} />
  }
</Canvas>

<script>
  import { lazy, signal } from 'canvasengine';

  const GameMap = lazy(() => import('./map.ce'));
  const showMap = signal(false);
  const open = () => showMap.set(true);
</script>
```

The bundler puts `map.ce` and what only it imports in a separate file. Props and children are given to the component as usual.

## Options

```ts
lazy(loader, options)
```

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `loader` | `() => Promise<Component \| { default: Component }>` | - | Function that imports the component |
| `options.loading` | `ComponentFunction` | - | Component shown while the code loads. It receives the same props, without the children |
| `options.fallback` | `ComponentFunction<{ error: any }>` | - | Component shown when the loading fails |

## Loading and Error States

```html
<script>
  import { lazy } from 'canvasengine';
  import Spinner from './spinner.ce';
  import LoadError from './load-error.ce';

  const GameMap = lazy(() => import('./map.ce'), {
    loading: Spinner,
    fallback: LoadError
  });
</script>

<GameMap />
```

`load-error.ce`:

```html
<script>
  const { error } = defineProps();
</script>

<Text text={error().message} />
```

Without a `fallback`, an error is thrown, with the original reason in its `cause`. A failed loading is not kept: the next time the component is shown, it is loaded again.

## Preloading

`preload()` loads the code without showing the component, for example when the player gets close to a door. The component then appears without waiting.

```ts
const GameMap = lazy(() => import('./map.ce'));

GameMap.preload();
```

It returns a promise, resolved when the component is ready and rejected when the loading fails.

::: tip
`preload()` loads the code of the component, not its images and sounds.
:::

::: warning
Call `lazy()` once, outside of a condition or a loop: each call creates a new component, with its own loading. The component must be inside a `Canvas`: a root component cannot be lazy.
:::
