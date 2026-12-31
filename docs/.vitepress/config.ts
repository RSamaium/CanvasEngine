import { defineConfig } from 'vitepress';
import llmstxt from 'vitepress-plugin-llms'
import { compile } from '@canvasengine/compiler/browser'

/**
 * Compiles the `.ce` files of the site. The Vite plugin of the compiler needs
 * Vite 8 and VitePress brings Vite 5, so the site calls the compiler itself.
 */
const canvasEngineComponents = () => ({
  name: 'canvasengine-components',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (id.endsWith('.ce')) return { code: compile(code, id).code, map: null }

    // Vite 5 breaks `let { a } = await import(b).then(c)` in a build: it reads
    // `a` before it calls `then`. Parentheses keep it from touching the line.
    const awaitedImport = /await (import\([^)]*\)\.then\(\((\w+)\) => \2\.\w+\))/g
    if (id.includes('/canvasengine/dist/') && awaitedImport.test(code)) {
      return { code: code.replace(awaitedImport, 'await ($1)'), map: null }
    }
  },
})

const guideMenu = [
  {
    text: "Quick Start",
    collapsed: false,
    items: [
      {
        text: "Installation",
        link: "/get_started/installation",
      },
      {
        text: "Start",
        link: "/get_started/start",
      }
    ],
  },
  {
    text: "Concepts",
    collapsed: false,
    items: [
      {
        text: "Template Syntax",
        link: "/concepts/template-syntax",
      },
      {
        text: "Reactivity",
        link: "/concepts/reactive",
      },
      {
        text: "Child Component",
        link: "/concepts/child-component",
      },
      {
        text: "Trigger",
        link: "/concepts/trigger",
      },
      {
        text: "Lifecycle",
        link: "/concepts/lifecycle",
      },
      {
        text: "Dependencies",
        link: "/concepts/dependencies",
      },
      {
        text: "Slot",
        link: "/concepts/slot",
      },
      {
        text: "Dynamic Components",
        link: "/concepts/dynamic-components",
      },
      {
        text: "Lazy Loading",
        link: "/concepts/lazy-loading",
      },
      {
        text: "Loading Assets",
        link: "/concepts/assets",
      },
      {
        text: "Primitive Animation",
        link: "/concepts/animation",
      },
      {
        text: "Styling",
        link: "/concepts/styling",
      },
      {
        text: "Gradients and patterns",
        link: "/concepts/fills",
      },
      {
        text: "Accessibility",
        link: "/concepts/accessibility",
      }
    ],
  },
  {
    text: "Components",
    collapsed: false,
    items: [
      {
        text: "Canvas",
        link: "/components/canvas",
      },
      {
        text: "Container",
        link: "/components/container",
      },
      {
        text: "RenderLayer",
        link: "/components/render-layer",
      },
      {
        text: "Graphics",
        link: "/components/graphic",
      },
      {
        text: "Svg",
        link: "/components/svg",
      },
      {
        text: "Text",
        link: "/components/text",
      },
      {
        text: "BitmapText",
        link: "/components/bitmap-text",
      },
      {
        text: "HTMLText",
        link: "/components/html-text",
      },
      {
        text: "Button",
        link: "/components/button",
      },
      {
        text: "Sprite",
        link: "/components/sprite",
      },
      {
        text: "Gif",
        link: "/components/gif",
      },
      {
        text: "NineSliceSprite",
        link: "/components/nine-slice-sprite",
      },
      {
        text: "Viewport",
        link: "/components/viewport",
      },
      {
        text: "Capture",
        link: "/components/capture",
      },
      {
        text: "TilingSprite",
        link: "/components/tiling-sprite",
      },
      {
        text: "Particles",
        link: "/components/particles",
      },
      {
        text: "Video",
        link: "/components/video",
      },
      {
        text: "Mesh",
        link: "/components/mesh",
      },
      {
        text: "Rope",
        link: "/components/rope",
      },
      {
        text: "Card3D",
        link: "/components/card-3d",
      },
      {
        text: "DOMContainer",
        link: "/components/dom-container",
      },
      {
        text: "Navigation",
        link: "/components/navigation",
      },
      {
        text: "Joystick",
        link: "/components/joystick",
      }
    ],
  },
  {
    text: "Directives",
    collapsed: false,
    items: [
      {
        text: "Controls",
        link: "/directives/controls",
      },
      {
        text: "Drag",
        link: "/directives/drag",
      },
      {
        text: "Sound",
        link: "/directives/sound",
      },
      {
        text: "Flash",
        link: "/directives/flash",
      },
      {
        text: "Afterimage",
        link: "/directives/afterimage",
      },
      {
        text: "Shake",
        link: "/directives/shake",
      }
    ],
  },
  {
    text: "Presets Components",
    collapsed: false,
    items: [
      {
        text: "Bar",
        link: "/presets/bar",
      },
      {
        text: "Loading",
        link: "/presets/loading",
      },
      {
        text: "Tilemap",
        link: "/presets/tilemap",
      },
      {
        text: "Weather",
        link: "/presets/weather",
      },
      {
        text: "NightAmbient",
        link: "/presets/night-ambiant",
      },
      {
        text: "DayNightCycle",
        link: "/presets/day-night",
      },
      {
        text: "GroundEffects",
        link: "/presets/ground-effects",
      },
      {
        text: "Footprints",
        link: "/presets/footprints",
      },
      {
        text: "Fx",
        link: "/presets/fx",
      }
    ],
  },
  {
    text: "AI Agent",
    collapsed: false,
    items: [
      {
        text: "Overview",
        link: "/agent/",
      },
      {
        text: "MCP Server",
        link: "/agent/mcp",
      },
      {
        text: "Tests",
        link: "/agent/testing",
      },
      {
        text: "In the Page",
        link: "/agent/browser",
      },
    ],
  },
  {
    text: "API",
    collapsed: false,
    items: [
      {
        text: "Element Object",
        link: "/api/element",
      },
      {
        text: "Context",
        link: "/api/context",
      },
      {
        text: "Testing",
        link: "/api/testing",
      },
      {
        text: "Mounted Canvases",
        link: "/api/devtools",
      },
      {
        text: "Use without Compiler",
        link: "/advanced/without-compiler",
      },
      {
        text: "Compile without Node",
        link: "/advanced/compile-without-node",
      },
      {
        text: "Size of a Game",
        link: "/advanced/bundle-size",
      },
      {
        text: "WebGPU",
        link: "/advanced/webgpu",
      }
    ],
  },
];

export default defineConfig({
  title: "Canvas Engine Documentation",
  description: "Reactive Canvas Framework",
  themeConfig: {
    search: {
      provider: "local",
    },
    repo: "https://github.com/RSamaium/CanvasEngine",
    nav: [
      {
        text: "Home",
        link: "https://canvasengine.net",
      },
      {
        text: "Guide",
        link: "/get_started/installation",
      },
    ],
    // One menu for all the pages: `llms.txt` repeats its whole list for each path given here
    sidebar: guideMenu,
  },
  vite: {
    plugins: [canvasEngineComponents(), llmstxt({ ignoreFiles: ['demo/*'] })]
  },
})
