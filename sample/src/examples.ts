import type { ComponentFunction } from 'canvasengine'

export type ExampleDefinition = {
  slug: string
  title: string
  load: () => Promise<{ default: ComponentFunction<any> }>
}

export const DEFAULT_EXAMPLE_SLUG = 'sprite-shadows'

export const EXAMPLES: ExampleDefinition[] = [
  { slug: 'hud-hp-sp', title: 'HUD · HP / SP', load: () => import('./hud-hp-sp.ce') },
  { slug: 'app', title: 'App & DOM Container', load: () => import('./app.ce') },
  { slug: 'box', title: 'Dialog Box', load: () => import('./box.ce') },
  { slug: 'cond-else-loop', title: 'Conditional Else Loop', load: () => import('./cond-else-loop.ce') },
  { slug: 'control', title: 'Controls · Boot', load: () => import('./control.ce') },
  { slug: 'controls-buttons', title: 'Controls · Buttons', load: () => import('./controls-buttons.ce') },
  { slug: 'controls-rect', title: 'Controls · Rectangle', load: () => import('./controls-rect.ce') },
  { slug: 'dependencies', title: 'Async Dependencies', load: () => import('./dependencies.ce') },
  { slug: 'flash', title: 'Flash Directive', load: () => import('./flash.ce') },
  { slug: 'flex', title: 'Flex Layout', load: () => import('./flex.ce') },
  { slug: 'focus-navigation-dom', title: 'Focus Navigation · DOM', load: () => import('./focus-navigation-dom.ce') },
  { slug: 'fog-of-war', title: 'Fog of War', load: () => import('./fogofwar.ce') },
  { slug: 'fog-walls', title: 'Fog of War · Walls', load: () => import('./fog-walls.ce') },
  { slug: 'footprints', title: 'Footprints', load: () => import('./footprints.ce') },
  { slug: 'freeze', title: 'Freeze System', load: () => import('./freeze.ce') },
  { slug: 'fx', title: 'FX Presets', load: () => import('./fx.ce') },
  { slug: 'fx-magic', title: 'FX · RPG Magic', load: () => import('./fx-magic.ce') },
  { slug: 'fx-battle', title: 'FX · Attacks & Epic', load: () => import('./fx-battle.ce') },
  { slug: 'afterimage', title: 'Afterimage (dash)', load: () => import('./afterimage.ce') },
  { slug: 'fx-cinematic', title: 'FX · Cinematic dash strike', load: () => import('./fx-cinematic.ce') },
  { slug: 'fx-projectile', title: 'FX · Projectile + impact', load: () => import('./fx-projectile.ce') },
  { slug: 'layout-center', title: 'Layout · Centered GUI', load: () => import('./layout-center-gui.ce') },
  { slug: 'layout-overlay-resize', title: 'Layout · Overlay & Resize', load: () => import('./layout-overlay-resize-gui.ce') },
  { slug: 'layout-validation', title: 'Layout · Validation Lab', load: () => import('./layout-validation.ce') },
  { slug: 'light', title: 'Dynamic Light', load: () => import('./light.ce') },
  { slug: 'loader-spritesheet', title: 'Spritesheet Loader', load: () => import('./loader-spritesheet.ce') },
  { slug: 'loop-render-order', title: 'Loop Render Order', load: () => import('./loop-render-order.ce') },
  { slug: 'preset', title: 'Weather & Gamepad', load: () => import('./preset.ce') },
  { slug: 'pretext', title: 'Pretext Layout', load: () => import('./pretext.ce') },
  { slug: 'shake', title: 'Shake Directive', load: () => import('./shake.ce') },
  { slug: 'sprite-effects', title: 'Sprite Effects', load: () => import('./sprite-effects.ce') },
  { slug: 'sprite-moving-custom', title: 'Custom Sprite Animation', load: () => import('./sprite-moving-custom.ce') },
  { slug: 'sprite-shadows', title: 'Sprite Shadows', load: () => import('./sprite-shadows.ce') },
  { slug: 'spritesheet', title: 'Spritesheet', load: () => import('./spritesheet.ce') },
  { slug: 'spritesheet-2', title: 'Spritesheet · Reactive', load: () => import('./spritesheet2.ce') },
  { slug: 'bitmap-text', title: 'BitmapText', load: () => import('./bitmap-text.ce') },
  { slug: 'render-layer', title: 'Render Layer', load: () => import('./render-layer.ce') },
  { slug: 'cache-as-texture', title: 'Cache as Texture', load: () => import('./cache-as-texture.ce') },
  { slug: 'particles', title: 'Particles', load: () => import('./particles.ce') },
  { slug: 'text-letters', title: 'Text Letters', load: () => import('./text-letters.ce') },
  { slug: 'capture', title: 'Capture', load: () => import('./capture.ce') },
  { slug: 'use-assets', title: 'Loading Assets', load: () => import('./use-assets.ce') },
  { slug: 'rope', title: 'Rope', load: () => import('./rope.ce') },
  { slug: 'gradients', title: 'Gradients & patterns', load: () => import('./gradients.ce') },
  { slug: 'accessibility', title: 'Accessibility', load: () => import('./accessibility.ce') },
  { slug: 'card-3d', title: 'Card 3D', load: () => import('./card-3d.ce') },
  { slug: 'html-text', title: 'HTML text', load: () => import('./html-text.ce') },
  { slug: 'gif', title: 'GIF', load: () => import('./gif.ce') },
  { slug: 'dom-sprite', title: 'DOM Sprite', load: () => import('./test.ce') },
  { slug: 'tiled', title: 'Tiled Map', load: () => import('./tiled.ce') },
  { slug: 'weather', title: 'Weather · Preset Lab', load: () => import('./weather.ce') },
  { slug: 'weather-cycle', title: 'Weather · Cycle & Ground', load: () => import('./weather-cycle.ce') },
  { slug: 'night-town', title: 'Day & Night · Town', load: () => import('./night-town.ce') },
  { slug: 'beach', title: 'Beach · Ground effects', load: () => import('./beach.ce') },
  { slug: '3d-scene', title: '3D · Scene (@canvasengine/3d)', load: () => import('./3d-scene.ce') },
  { slug: '3d-model', title: '3D · Animated glTF (Model3D)', load: () => import('./3d-model.ce') },
  { slug: '3d-effects', title: '3D · Sprites, particles & effects', load: () => import('./3d-effects.ce') },
  { slug: '3d-world', title: '3D · 2D surfaces, monitors, instances', load: () => import('./3d-world.ce') },
  { slug: '3d-advanced', title: '3D · Portal, blending, particle pool', load: () => import('./3d-advanced.ce') },
  { slug: '3d-split', title: '3D · Split screen', load: () => import('./3d-split.ce') },
  { slug: 'showcase', title: 'Showcase (docs screenshots)', load: () => import('./showcase.ce') },
]

export function getExample(slug: string | null | undefined): ExampleDefinition {
  return EXAMPLES.find((example) => example.slug === slug)
    ?? EXAMPLES.find((example) => example.slug === DEFAULT_EXAMPLE_SLUG)!
}

export function getExampleUrl(slug: string, currentUrl: string): string {
  const url = new URL(currentUrl)
  url.searchParams.set('example', slug)
  return `${url.pathname}${url.search}${url.hash}`
}
