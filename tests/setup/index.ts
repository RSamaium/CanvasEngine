// Tests marked `@vitest-environment node` have no page to prepare
if (typeof window !== 'undefined') await import('./canvas')
