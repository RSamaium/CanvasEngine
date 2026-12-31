/// <reference types="vitest" />
import { defineConfig } from 'vite'
import path from 'path'
export default defineConfig(async () => {
    return {
        resolve: {
            alias: {
                'canvasengine': path.resolve(__dirname, 'packages/core/src'),
                'pixi-viewport': path.resolve(__dirname, 'packages/core/node_modules/pixi-viewport'),
                '@modelcontextprotocol/sdk': path.resolve(__dirname, 'packages/agent/node_modules/@modelcontextprotocol/sdk/dist/esm')
            }
        },
        test: {
            environment: 'jsdom',
            pool: 'forks',
            setupFiles: ['./tests/setup/index.ts'],
            exclude: [
                '**/sample/**',
                '**/tests/visual/**',
                '**/node_modules/**',
                // Worktrees of other sessions: their tests would run against this checkout
                '**/.claude/**'
            ],
            coverage: {
                include: [
                    'packages/**'
                ]
            }
        }
    }
})
