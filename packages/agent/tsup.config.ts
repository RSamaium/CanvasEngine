import { defineConfig } from 'tsup'

export default defineConfig([
  {
    // Inserted as text in the page, so it is a single script without imports
    entry: { page: 'src/page.ts' },
    format: ['iife'],
    target: 'es2022',
    platform: 'browser',
    minify: true,
    outDir: 'dist',
  },
  {
    // Runs in the page or in Node: nothing here may depend on Node
    entry: { index: 'src/index.ts', webmcp: 'src/webmcp.ts' },
    format: ['esm'],
    target: 'es2022',
    platform: 'browser',
    dts: true,
    sourcemap: true,
    outDir: 'dist',
  },
  {
    entry: { vite: 'src/vite.ts', vitest: 'src/vitest.ts' },
    format: ['esm'],
    target: 'node20',
    platform: 'node',
    dts: true,
    sourcemap: true,
    // The page script is found next to the file that reads it
    splitting: false,
    outDir: 'dist',
  },
  {
    entry: { mcp: 'src/mcp.ts' },
    format: ['esm'],
    target: 'node20',
    platform: 'node',
    sourcemap: true,
    splitting: false,
    banner: { js: '#!/usr/bin/env node' },
    outDir: 'dist',
  },
])
