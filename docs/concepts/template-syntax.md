# Template Syntax

<script setup>
import conditionalRenderingExample from './examples/conditional-rendering.js'
</script>

## Static properties

You can use static properties in your components.

```html
<Text text="Hello World" />
<Text text='Single quotes are supported' />
<Text text="" />
```

Static values must be quoted. Use braces for JavaScript values, for example
`size={14}` rather than `size=14`.

## Binding properties

You can use reactive properties in your components. Use the `{}` syntax to bind a property.
```html
<Text text={text} />

<script>
  const text = 'Hello World';
</script>
```

::: tip
If the attribute name is the same as the variable, you can simplify:

```html
<Text text />

<script>
  const text = 'Hello World';
</script>
```
:::

::: warning Grammar
Literal `@` prefixes inside expressions are no longer supported. Only template directives such as `@if`, `@else`, and `@for` use the `@` prefix.
:::

Literal `@` characters are supported in text content, such as
`<p>contact@example.com</p>`.

### Spread properties

Both CanvasEngine's concise spread syntax and the JSX-style form are accepted:

```html
<Container ...props />
<Container {...props} />
<Container {...getProps()?.container} />
```

Use the form with braces for complex JavaScript expressions.

### Comments

HTML and JSX-style comments can be used between template children and between
conditional branches:

```html
<Container>
  <!-- HTML comment -->
  {/* JSX-style comment */}
</Container>
```

### Expressions and computed

A single variable or property (`text={nb}`, `text={user.name}`) and a value without variables (`text={1 + 1}`) are passed as they are. An expression containing a function call is wrapped in `computed` as written.

```html
<Text text={1 + 1} />
<Text text={nb() + 1} />
```

Compiles to:

```js
h(Text, { text: 1 + 1 })
h(Text, { text: computed(() => nb() + 1) })
```

In an expression without any call, the compiler treats each bare variable as a signal and calls it: `text={nb + 1}` compiles to `computed(() => nb() + 1)`. Properties (`user.name`) are left as written.

#### Ternaries

In a ternary without any call, each bare variable is read when the expression runs: a signal is called, a plain value (such as a loop variable) is used as is. The value updates when any signal of the ternary changes, whichever branch is taken.

```html
<Text text={frozen ? "FROZEN" : "ACTIVE"} />
<Model3D animation={moving ? (running ? "Running" : "Walking") : "Idle"} />
```

`frozen`, `moving` and `running` can be signals or plain values. When the ternary contains a call (`selected() ? a : b`), it is compiled as written, like any expression with a call.

Texts follow the same rule. This one is updated each time `score` changes, because it calls it:

```html
<Text text={`Score ${score()}`} />
```

Nested object and array values support the same JavaScript expressions. Call signals explicitly when a nested value must be reactive:

```html
<Button
  style={{
    backgroundColor: {
      normal: selected() ? '#3f3f46' : '#27272a',
      hover: '#52525b'
    },
    text: { color: statusColor() }
  }}
/>
```

Because this object contains function calls, the compiler wraps the complete object in `computed`. An object containing only static values stays unchanged.

## Event listeners

You can use event listeners in your components

```html
<Rect width={100} height={100} color="red" click={click} />

<script>
  const click = () => {
    console.log("clicked");
  };
</script>
```

::: tip
If the attribute name is the same as the variable, you can simplify:

```html
<Rect width={100} height={100} color="red" click />

<script>
  const click = () => {
    console.log("clicked");
  };
</script>
```
:::

::: tip
You can use arrow functions in your event listeners.

```html
<Rect width={100} height={100} color="red" click={() => console.log("clicked")} />
```
:::

### Mouse buttons

`click` is called by the left button of the mouse, by a tap with a finger, and by the keyboard on an [accessible](/concepts/accessibility) element. The other buttons of the mouse do not call it, so an element can have one action for each button:

```html
<Rect width={100} height={100} color="red" click={attack} rightclick={openMenu} />

<script>
  const attack = () => {
    console.log("attack");
  };
  const openMenu = () => {
    console.log("menu");
  };
</script>
```

| Event | Left button | Middle button | Right button | Finger |
|-------|-------------|---------------|--------------|--------|
| `click` | yes | no | no | yes |
| `rightclick` | no | no | yes | no |
| `pointertap` | yes | yes | yes | yes |

::: tip
`pointertap` receives every button. Read `event.button` to know which one: `0` for the left button, `1` for the middle one, `2` for the right one.
:::

> Use PixiJS events (https://pixijs.download/release/docs/scene.Container.html)

## Conditional rendering

You can use the `@if` directive to conditionally render a component.

```angular-html
<Container>
   @if (show) {
     <Text text="Hello World" />
   }
</Container>

<script>
  const show = true;
</script>
```

`@if` can also be used as the root template structure.

### @if/@else if/@else

You can use `@else if` and `@else` to create more complex conditional logic:

```angular-html
<Container>
   @if (score() >= 90) {
     <Text text="Grade: A+" color="gold" />
   }
   @else if (score() >= 80) {
     <Text text="Grade: A" color="green" />
   }
   @else if (score() >= 70) {
     <Text text="Grade: B" color="blue" />
   }
   @else if (score() >= 60) {
     <Text text="Grade: C" color="orange" />
   }
   @else {
     <Text text="Grade: F" color="red" />
   }
</Container>

<script>
  const score = signal(85);
</script>
```

### Interactive Example

Try this interactive example to see how `@if/@else if/@else` works:

<Playground v-bind="conditionalRenderingExample" />

## Loops

You can use the `@for` directive to loop over an array or an object.

```angular-html
<Container>
  @for (item of items) {
    <Text text={item} />
  }
</Container>

<script>
  const items = ['Hello', 'World'];
</script>
```

`@for` can also be used as the root template structure.

::: warning With objects array

If `item` is a signal (see chapter on reactivity), use `item()` to access it.

```angular-html
<Container>
  @for (item of items) {
    <Text text={item().text} />
  }
</Container>


<script>
  const items = [{
    text: 'Hello'
  }, {
    text: 'World'
  }];
</script>
```
:::

### With objects

You can use the `@for` directive to loop over an object.

```angular-html
<Container>
  @for ((item, key) of items) {
    <Text text={item} /> - <Text text={key} />
  }
</Container>

<script>
  const items = { 'Hello': 'World', 'Foo': 'Bar' }
</script>
```

### Advanced usage

The `@for` directive supports advanced iteration options:

#### Tracking items

When an array is replaced by a new array, use `track` to preserve children whose identity did not change:

```html
<Container>
  @for (item of items; track item.id) {
    <Text text={item.name} />
  }
</Container>

<script>
  const items = signal([{ id: 1, name: 'Player' }]);

  // The child for id 1 is reused.
  items.set([{ id: 1, name: 'Player' }]);
</script>
```

When an item keeps its identity but its value changes, its element stays mounted and takes the new values, and its events (`click={() => select(item)}`) give the new item. The components inside the item keep their own state (a counter, a hover) and receive their new props through `defineProps`. A nested `@if` or `@for` keeps the item it was created with.

Without `track`, replacing the whole array keeps the legacy behavior and recreates the loop children.

#### Using method calls

You can iterate over the result of a function call:

```html
<Container>
  @for (item of getItems()) {
    <Text text={item} />
  }
</Container>

<script>
  function getItems() {
    return ['Hello', 'World'];
  }
</script>
```

#### Using method calls with parameters

You can pass parameters to the function:

```html
<Container>
  @for (item of getItems(5, 'prefix')) {
    <Text text={item} />
  }
</Container>

<script>
  function getItems(count, prefix) {
    return Array.from({length: count}, (_, i) => `${prefix}-${i+1}`);
  }
</script>
```

#### Using object properties and methods

You can iterate over object properties and methods:

```html
<Container>
  @for (sprite of sprites.items) {
    <Sprite texture={sprite.texture} />
  }
</Container>

<script>
  const sprites = {
    items: [
      { texture: 'player.png' },
      { texture: 'enemy.png' }
    ]
  };
</script>
```

Or combine object properties with method calls:

```html
<Container>
  @for (sprite of gameState.getVisibleSprites(maxCount)) {
    <Sprite texture={sprite.texture} />
  }
</Container>

<script>
  const maxCount = 10;
  const gameState = {
    getVisibleSprites(limit) {
      // Return only visible sprites, limited by count
      return sprites.filter(s => s.visible).slice(0, limit);
    }
  };
</script>
```

The iterable can also use a root function call followed by property access, optional chaining, or a fallback expression:

```html
<Container>
  @for (objective of selectedQuest()?.objectives ?? []; track objective.id) {
    <Text text={objective.label} />
  }
</Container>
```

An iterable containing a function call is compiled as a reactive `computed` source.

## Template errors

Compiler errors include a stable diagnostic code, the source location, the offending line, a pointer, and a suggested correction:

```text
Error parsing template in /app/quest-menu.ce
[CE_TEMPLATE_INVALID_FOR] Invalid @for directive. (line 12, column 3)

12 |   @for (item items) {
   |   ^

Hint: Expected "@for (item of items) { ... }".
```

Dedicated diagnostics cover malformed control directives, invalid dynamic expressions, mismatched or unclosed tags, and unclosed attribute quotes or braces.
