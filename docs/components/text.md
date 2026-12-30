# Text Component

Use `Text` for labels, HUD values, menu items, dialogue, debug output, and any canvas-rendered text.

## Minimal example

```html
<Text text="Hello World" size={20} color="#ffffff" />
```

## Properties

You can use all properties from Display Object.

### style

Style object from [PixiJS Text](https://pixijs.download/release/docs/text.TextStyle.html).

### text

`text?: string`

Text to display.

### color

`color?: string | gradient | image`

Text color. This is a shortcut for `style.fill`. It can be [a gradient or an image](/concepts/fills):

```html
<Text text="Victory" size={60} color={{ from: '#ffe259', to: '#ff5f3c' }} />
```

### size

`size?: string`

Font size. This is a shortcut for `style.fontSize`.

### fontFamily

`fontFamily?: string`

Font family. This is a shortcut for `style.fontFamily`.

### Layout fitting

Text participating in Yoga uses `objectFit="none"` by default, so a constrained
layout box never makes the authored font silently smaller. Wrapped text should
be given an appropriate width or `wordWrapWidth`; overflow remains visible and
can be diagnosed directly.

Use `objectFit="scale-down"` explicitly when shrinking a label to fit its box is
the intended design:

```html
<Text
  width={160}
  height={24}
  text="Shrink this label if necessary"
  objectFit="scale-down"
/>
```

## Typewriter

```html
<Text text="Hello World" typewriter={{ speed: 1 }} />
```

`typewriter?: {
  speed?: number;
  onComplete?: () => void;
  skip?: Trigger;
  sound?: {
    src: string;
    volume?: number;
    rate?: number;
  };
}`

Object to configure typewriter effect:

- `speed`: Animation speed of the typewriter effect
- `onComplete`: Callback function when the animation completes
- `skip`: Trigger to skip the current animation
- `sound`: Sound configuration for typewriter effect
  - `src`: Path to the audio file to play for each character
  - `volume`: Volume level from 0.0 to 1.0 (default: 0.5)
  - `rate`: Playback rate/speed of the sound (default: 1.0)

### Example with skip trigger

```html
<Text text="Hello World" typewriter={ { skip } } />

<script>
import { trigger } from 'canvasengine'

const skip = trigger()

// Skip the typewriter effect.
skip.start()
</script>
```

### Example with sound effect

```html
<Text 
  text="Hello World! This is a typewriter effect with sound." 
  typewriter={{ 
    speed: 1,
    sound: {
      src: "/assets/typewriter.mp3",
      volume: 0.3,
      rate: 1.2
    }
  }} 
/>
```

This will play a typewriter sound effect for each character as the text appears. The sound system automatically calculates the duration of the audio file and uses it to prevent overlapping sounds, ensuring a clean typewriter effect even at high speeds.

## Animated letters

`letters` moves each letter of the text. Give the name of an effect:

```html
<Text text="I am so cold..." letters="shake" />
```

| Effect | What it does | `amplitude` |
|--------|--------------|-------------|
| `shake` | Letters tremble: fear, anger, cold | `1.5` pixels |
| `wave` | A wave goes through the text | `4` pixels |
| `bounce` | Letters jump one after the other | `8` pixels |
| `pulse` | Letters grow one after the other | `0.25`: 25% bigger |
| `rainbow` | Colors go through the text. Use it on a white text | |

Set its strength and its speed with an object. A `speed` of 2 is twice as fast:

```html
<Text text="Level up!" letters={{ effect: 'wave', amplitude: 8, speed: 2 }} />
```

### Your own effect

Give a function. It is called at each frame for each letter, with its place in the text and the time in seconds:

```html
<Text text="Welcome" letters={float} />

<script>
  const float = (letter, index, time) => {
    letter.y = Math.sin(time + index) * 6
    letter.rotation = Math.sin(time * 2 + index) * 0.1
  }
</script>
```

`x` and `y` are offsets from the normal place of the letter. You can also change `scale`, `rotation`, `skew`, `alpha` and `tint`. Everything is put back before each call, so nothing adds up.

### With typewriter

Both work together: letters are animated as they appear.

```html
<Text text="Who is there?" typewriter={{ speed: 1 }} letters="shake" />
```

### Good to know

- `letters` can be a signal. With `null`, the text is drawn normally again.
- The size of the text and its place in a layout do not change.
- Each letter is an object to draw: keep it for titles and dialogues, not for long pages.
- A gradient color applies to each letter, not to the whole text. `tagStyles` is not supported, nor are the scripts whose letters join, such as Arabic.

<!-- @include: ./_display-object.md -->
