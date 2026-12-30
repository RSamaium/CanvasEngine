# BitmapText Component

Use `BitmapText` for a text which changes often: damage numbers, scores, timers, counters. Its letters are drawn once in a texture, so a new value costs very little. [`Text`](/components/text) draws the whole text again each time.

## Minimal example

```html
<BitmapText text={score} size={24} color="#ffd166" fontFamily="Arial" />

<script>
  import { signal } from 'canvasengine'

  const score = signal(0)
</script>
```

## Properties

| Prop | Type | Description |
|------|------|-------------|
| `text` | `string \| number` | Text to display |
| `size` | `number \| string` | Font size. Shortcut for `style.fontSize` |
| `color` | `string \| number` | Text color. Shortcut for `style.fill` |
| `fontFamily` | `string` | Any font of the page. Shortcut for `style.fontFamily` |
| `font` | `string` | Path of a bitmap font file (`.fnt` or `.xml`), used instead of `fontFamily` |
| `style` | `object` | Style from [PixiJS TextStyle](https://pixijs.download/release/docs/text.TextStyle.html) |

All of them can be signals.

## With a font file

```html
<BitmapText text={damage} font="fonts/damage.fnt" size={32} />
```

The text is hidden until its font is loaded. The images of the font are found next to the file.

## Text or BitmapText?

- `BitmapText`: the text changes often, or there are many of them.
- `Text`: long texts, `typewriter`, shadows, and languages with many different characters. Each new character of a `BitmapText` takes some place in its texture.

A web font must be loaded before the first `BitmapText` which uses it: the letters are drawn only once.

<!-- @include: ./_display-object.md -->
