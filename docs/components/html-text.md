# HTMLText Component

Use `HTMLText` when one text needs several styles: a bold word, a colored name, a list.

```html
<HTMLText html="You win <b>50 coins</b>, <i>brave</i> traveller!" size={28} color="white" />
```

The usual tags work: `<b>`, `<i>`, `<u>`, `<s>`, `<br>`, `<sup>`, `<sub>`, `<ul>`, and `style="..."`.

## Your own tags

`tags` gives a style to a tag. Invent the ones your game needs:

```html
<HTMLText html="The <gold>King</gold> wants the <item>Sword of Dawn</item>" tags />

<script>
  const tags = {
    gold: { fill: '#ffd166', fontWeight: 'bold' },
    item: { fill: '#7cc4ff', fontStyle: 'italic' },
  }
</script>
```

A tag accepts `fill`, `fontSize`, `fontFamily`, `fontWeight`, `fontStyle`, `letterSpacing`, `stroke` and `dropShadow`.

## Several lines

`width` cuts the lines. The letters keep their size.

```html
<HTMLText html={story} width={300} />
```

## Properties

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `html` | `string` | | Text with HTML tags |
| `tags` | `object` | | Style of each tag |
| `width` | `number` | | Width at which the lines are cut |
| `color` | `string` or `number` | `black` | Color of the text |
| `size` | `number` | `26` | Size of the letters, in pixels |
| `fontFamily` | `string` | `Arial` | Font. Load it with `Assets` before, to have it in the image |
| `style` | `object` | | Any option of a PixiJS `HTMLTextStyle` |

All of them can be signals.

## What a player writes

`html` is read as HTML, so a name such as `<img onerror=...>` would run code in the page. Always escape a text you did not write yourself:

```html
<HTMLText html={message} />

<script>
  import { computed, escapeHTML, signal } from 'canvasengine'

  const name = signal('')
  const message = computed(() => `Welcome <b>${escapeHTML(name())}</b>`)
</script>
```

## Good to know

- The browser draws the text a little later, usually at the next frames. For a text which changes all the time, `Text` is lighter.
- The images of the page (`<img src="...">`) are not shown, and links cannot be clicked.
- `color` and the tags accept only plain colors.

<!-- @include: ./_display-object.md -->
