# Accessibility

A canvas is only an image for the browser: a screen reader sees nothing in it, and the Tab key goes over it. The `accessible` prop gives an element to both.

```html
<Button text="Play" click={start} accessible={true} />
<Sprite image="chest.png" click={open} accessible="Open the chest" />
<Button text="Play" click={start} accessible={{ title: 'Start the game', tabIndex: 1 }} />
```

An invisible HTML tag is placed over the element and follows it. Tab goes from one to the next, Enter or Space clicks it, and the browser draws its focus frame around it.

It works on every element: `Button`, `Sprite`, `Text`, `Container`...

## Options

`true` uses the `text` of the element as its title. A string is the title. For more, give an object:

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `title` | `string` | `text` of the element | What the screen reader says |
| `hint` | `string` | | Said instead of the title, when more words are useful |
| `tabIndex` | `number` | `0` | Order of the Tab key, for an element which can be clicked. `-1` takes it out of the order |
| `type` | `string` | `"button"` | HTML tag: `"button"`, `"div"`, `"h1"`... It cannot change later |
| `text` | `string` | `text` of the element | Text of the tag, for another type than `"button"` |
| `disabled` | `boolean` | `false` | Says that the element cannot be used for now. `Button` gives its own `disabled` |
| `children` | `boolean` | `true` | `false` hides everything inside the element from the screen reader |

All of them can be signals, so a life bar can say its value:

```html
<Container accessible={{ title, type: 'div' }}>
  <LifeBar />
</Container>

<script>
  import { computed, signal } from 'canvasengine'

  const life = signal(3)
  const title = computed(() => `Life: ${life()} of 5`)
</script>
```

## Settings

There is nothing to enable: the tags are created as soon as an element is `accessible`. The mouse goes through them, so hovers and presses work as before.

The options of PixiJS stay available. `debug` shows the tags, to check their place:

```ts
bootstrapCanvas(root, App, {
  accessibilityOptions: { debug: true },
})
```

## Good to know

- The order of the Tab key follows the order of the elements in the template, unless `tabIndex` says otherwise.
- A click made with the keyboard calls `click`, `pointertap` and `tap`, without a pointer position. `pointerdown` and `pointerup` are not called: use `click` for what must work with the keyboard.
- Enter and Space also reach the `controls` of your game, if they use these keys.
- `accessible` and [FocusContainer](/components/focus-container) are different: `FocusContainer` moves the focus inside the game, with the arrows or a gamepad, and says nothing to the screen readers.
