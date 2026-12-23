import { beforeEach, describe, expect, test, vi } from 'vitest'
import { Sprite, signal, Canvas, mount } from 'canvasengine'
import { Assets, Texture } from 'pixi.js'
import { TestBed } from '../../packages/core/testing'
import { CanvasSprite } from '../../packages/core/src/components/Sprite'
import { GlobalAssetLoader } from '../../packages/core/src/utils/GlobalAssetLoader'

function createAnimatedHitboxSprite(hitbox: { w: number; h: number; anchorMode?: 'top-left' | 'center' | 'foot' }) {
    const sprite = new CanvasSprite()
    sprite.hitbox = hitbox

    ;(sprite as any).spritesheet = {}
    ;(sprite as any).currentAnimationContainer = { children: [{}] }
    ;(sprite as any).currentAnimation = {
        frames: [[Texture.EMPTY]],
        sprites: [{ time: 0, frameX: 0, frameY: 0 }],
        name: 'stand',
        animations: [],
        params: [],
        data: {
            spriteWidth: 64,
            spriteHeight: 128,
            image: 'hero.png',
            spriteRealSize: { width: 32, height: 96 }
        }
    }

    return sprite
}

function createTimedSprite(times: number[], onFinish?: () => void) {
    const sprite = new CanvasSprite()
    ;(sprite as any).spritesheet = {}
    ;(sprite as any).onFinish = onFinish
    ;(sprite as any).currentAnimationContainer = { children: [{}] }
    ;(sprite as any).currentAnimation = {
        frames: [[Texture.EMPTY, Texture.EMPTY, Texture.EMPTY, Texture.EMPTY]],
        sprites: times.map((time, i) => ({ time, frameX: i, frameY: 0 })),
        name: 'attack',
        animations: [],
        params: [],
        data: {}
    }
    return sprite
}

describe('Sprite Component', () => {
    test('creates sprite component with basic properties', async () => {
        const spriteElement = await TestBed.createComponent(Sprite, {
            x: 100,
            y: 50,
            width: 64,
            height: 64
        })

        expect(spriteElement).toBeDefined()
        expect(typeof spriteElement).toBe('object')
        expect((spriteElement.componentInstance as any).x).toBe(100)
        expect((spriteElement.componentInstance as any).y).toBe(50)
    })

    test('creates sprite component with rectangle', async () => {
        const spriteElement = await TestBed.createComponent(Sprite, {
            rectangle: {
                x: 0,
                y: 0,
                width: 32,
                height: 32
            }
        })

        expect(spriteElement).toBeDefined()
    })

    test('creates sprite component with basic sheet', async () => {
        const spriteElement = await TestBed.createComponent(Sprite, {
            sheet: {
                definition: {
                    width: 256,
                    height: 256,
                    spriteWidth: 64,
                    spriteHeight: 64,
                    textures: {}
                }
            }
        })

        expect(spriteElement).toBeDefined()
    })

    test('handles scale mode property', async () => {
        const spriteElement = await TestBed.createComponent(Sprite, {
            scaleMode: 0,
            width: 32,
            height: 32
        })

        expect(spriteElement).toBeDefined()
    })

    test('handles dynamic properties with signals', async () => {
        const dynamicX = signal(0)
        const dynamicY = signal(0)

        const spriteElement = await TestBed.createComponent(Sprite, {
            x: dynamicX,
            y: dynamicY,
            width: 64,
            height: 64
        })

        expect(spriteElement).toBeDefined()
        expect((spriteElement.componentInstance as any).x).toBe(0)
        expect((spriteElement.componentInstance as any).y).toBe(0)

        dynamicX.set(100)
        dynamicY.set(200)

        expect((spriteElement.componentInstance as any).x).toBe(100)
        expect((spriteElement.componentInstance as any).y).toBe(200)
    })

    test('handles sprite without context', () => {
        expect(() => {
            TestBed.createComponent(Sprite, {
                width: 32,
                height: 32
            })
        }).not.toThrow()
    })

    test('handles loader callbacks', async () => {
        const onProgress = vi.fn()
        const onComplete = vi.fn()

        const spriteElement = await TestBed.createComponent(Sprite, {
            width: 64,
            height: 64,
            loader: {
                onProgress: onProgress,
                onComplete: onComplete
            }
        })

        expect(spriteElement).toBeDefined()
        expect(onProgress).toBeDefined()
        expect(onComplete).toBeDefined()
    })

    test('handles basic spritesheet parameters', async () => {
        const onFinish = vi.fn()

        const spriteElement = await TestBed.createComponent(Sprite, {
            sheet: {
                definition: {
                    width: 128,
                    height: 128,
                    spriteWidth: 32,
                    spriteHeight: 32,
                    textures: {}
                },
                onFinish: onFinish
            }
        })

        expect(spriteElement).toBeDefined()
        expect(onFinish).toBeDefined()
    })

    test('component instance has correct methods', async () => {
        const spriteElement = await TestBed.createComponent(Sprite, {
            width: 32,
            height: 32
        })

        const instance = spriteElement.componentInstance as any
        expect(instance).toBeDefined()
        expect(typeof instance.onMount).toBe('function')
        expect(typeof instance.onUpdate).toBe('function')
        expect(typeof instance.onDestroy).toBe('function')
        expect(typeof instance.play).toBe('function')
        expect(typeof instance.stop).toBe('function')
        expect(typeof instance.has).toBe('function')
        expect(typeof instance.get).toBe('function')
        expect(typeof instance.isPlaying).toBe('function')
    })

    test('keeps custom animation when moving without stand or walk animations', () => {
        const sprite = new CanvasSprite()
        const runAnimation = {
            frames: [[Texture.EMPTY]],
            sprites: [],
            name: 'run',
            animations: [],
            params: [],
            data: {}
        }

        ;(sprite as any).animations = new Map([['run', runAnimation]])
        ;(sprite as any).spritesheet = {}
        ;(sprite as any).sheetCurrentAnimation = 'run'
        ;(sprite as any).currentAnimation = runAnimation

        expect((sprite as any).getMovementAnimationName(true)).toBe('run')
        expect((sprite as any).getMovementAnimationName(false)).toBe('run')
    })

    test('falls back to an existing animation instead of missing stand or walk on reset', () => {
        const sprite = new CanvasSprite()

        ;(sprite as any).animations = new Map([
            ['idle', {
                frames: [[Texture.EMPTY]],
                sprites: [],
                name: 'idle',
                animations: [],
                params: [],
                data: {}
            }]
        ])

        expect((sprite as any).getPlayableAnimationName('walk')).toBe('idle')
        expect((sprite as any).getPlayableAnimationName('stand')).toBe('idle')
    })

    test('uses top-left hitbox alignment by default', () => {
        const sprite = createAnimatedHitboxSprite({ w: 32, h: 48 })

        sprite.update({ deltaRatio: 1 })

        expect(sprite.anchor.x).toBeCloseTo(0.25)
        expect(sprite.anchor.y).toBeCloseTo(0.5)
    })

    test('can align to the hitbox center', () => {
        const sprite = createAnimatedHitboxSprite({
            w: 32,
            h: 48,
            anchorMode: 'center'
        })

        sprite.update({ deltaRatio: 1 })

        expect(sprite.anchor.x).toBeCloseTo(0.5)
        expect(sprite.anchor.y).toBeCloseTo(0.6875)
    })

    test('can align to the character foot point', () => {
        const sprite = createAnimatedHitboxSprite({
            w: 32,
            h: 48,
            anchorMode: 'foot'
        })

        sprite.update({ deltaRatio: 1 })

        expect(sprite.anchor.x).toBeCloseTo(0.5)
        expect(sprite.anchor.y).toBeCloseTo(0.875)
    })

    test('keeps sprite and hitbox bottoms aligned when spriteRealSize is not provided', () => {
        const sprite = new CanvasSprite()
        sprite.hitbox = { w: 32, h: 48 }

        ;(sprite as any).applyHitboxAnchor(64, 128)

        expect(sprite.anchor.x).toBeCloseTo(0.25)
        expect(sprite.anchor.y).toBeCloseTo(0.625)
    })

    test('does not offset a sprite when the hitbox matches the frame size', () => {
        const sprite = new CanvasSprite()
        sprite.hitbox = { w: 32, h: 32 }

        ;(sprite as any).applyHitboxAnchor(32, 32)

        expect(sprite.anchor.x).toBeCloseTo(0)
        expect(sprite.anchor.y).toBeCloseTo(0)
    })

    test('ignores hitbox alignment when the sprite anchor is unavailable', () => {
        const sprite = new CanvasSprite()
        sprite.hitbox = { w: 32, h: 48 }
        Object.defineProperty(sprite, 'anchor', {
            configurable: true,
            value: null
        })

        expect(() => (sprite as any).applyHitboxAnchor(64, 128)).not.toThrow()
    })

    describe('Global Asset Loader Integration', () => {
        test('globalLoader is available in context', async () => {
            const canvasElement = await TestBed.createComponent(Sprite, {
                width: 32,
                height: 32
            })

            // Access the canvas element's context
            const canvasParent = canvasElement.parent
            expect(canvasParent).toBeDefined()
            
            const globalLoader = canvasParent?.props?.context?.globalLoader
            expect(globalLoader).toBeDefined()
            expect(globalLoader).toBeInstanceOf(GlobalAssetLoader)
        })

        test('sprite can access globalLoader from context', async () => {
            const spriteElement = await TestBed.createComponent(Sprite, {
                width: 32,
                height: 32
            })

            const instance = spriteElement.componentInstance as any
            expect(instance).toBeDefined()
            
            // The globalLoader should be accessible from the sprite's context
            const canvasParent = spriteElement.parent
            const globalLoader = canvasParent?.props?.context?.globalLoader
            expect(globalLoader).toBeDefined()
        })
    })

    describe('Destruction during async initialization', () => {
        function createSheetSprite() {
            const pending: { resolve: (texture: Texture) => void; progress: (value: number) => void }[] = []
            vi.spyOn(Assets, 'load').mockImplementation(((_url: string, onProgress?: (value: number) => void) =>
                new Promise<Texture>(resolve => {
                    pending.push({ resolve, progress: value => onProgress?.(value) })
                })) as any)

            const sprite = new CanvasSprite()
            const globalLoader = new GlobalAssetLoader()
            const params = {
                props: {
                    context: { tick: signal(0), app: () => null, globalLoader },
                    sheet: {
                        playing: 'stand',
                        definition: {
                            image: 'hero.png',
                            framesWidth: 4,
                            framesHeight: 1,
                            textures: {
                                stand: { animations: [[{ time: 0, frameX: 0, frameY: 0 }]] },
                                walk: { animations: [[{ time: 0, frameX: 1, frameY: 0, scale: [1, 1] }]] },
                            },
                        },
                    },
                },
                propObservables: {},
            }
            const flushLoads = async () => {
                const texture = new Texture({ frame: undefined })
                Object.defineProperty(texture, 'width', { value: 256 })
                Object.defineProperty(texture, 'height', { value: 64 })
                // Resolve every load, including the ones started by a resumed init
                for (let i = 0; i < 10 && pending.length; i++) {
                    for (const load of pending.splice(0)) {
                        load.progress(0.5)
                        load.progress(1)
                        load.resolve(texture)
                    }
                    await new Promise(resolve => setTimeout(resolve))
                }
            }

            return { sprite, params, flushLoads }
        }

        test('does not resume initialization after being destroyed', async () => {
            const { sprite, params, flushLoads } = createSheetSprite()
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
            const playSpy = vi.spyOn(sprite, 'play')

            const mounting = sprite.onMount(params as any)
            await sprite.onDestroy(null as any, () => {})
            await flushLoads()
            await expect(mounting).resolves.toBeUndefined()

            expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('not found in tracker'))
            expect(playSpy).not.toHaveBeenCalled()
            expect(sprite.has('stand')).toBe(false)

            warn.mockRestore()
            vi.restoreAllMocks()
        })

        test('releases its element when it is destroyed before being mounted', async () => {
            const sprite = new CanvasSprite()
            const release = vi.fn()

            await sprite.onDestroy(null as any, release)

            expect(release).toHaveBeenCalledOnce()
            expect(sprite.destroyed).toBe(true)
        })

        test('ignores play() on a destroyed sprite', async () => {
            const { sprite, params, flushLoads } = createSheetSprite()

            const mounting = sprite.onMount(params as any)
            await flushLoads()
            await mounting
            expect(sprite.has('stand')).toBe(true)

            await sprite.onDestroy(null as any, () => {})
            expect(() => sprite.play('walk')).not.toThrow()

            vi.restoreAllMocks()
        })
    })

    describe('time-based sheet animation', () => {
        // frames start at 0, 10, 20, 30 ticks of 1/60s
        const run = (fps: number) => {
            const onFinish = vi.fn()
            const sprite = createTimedSprite([0, 10, 20, 30], onFinish)
            const step = 60 / fps
            let updates = 0
            while (!onFinish.mock.calls.length && updates < 1000) {
                sprite.update({ deltaRatio: step })
                updates++
            }
            return { updates, ticks: updates * step }
        }

        test('lasts the same time at 60, 30 and 15 fps', () => {
            const at60 = run(60)
            const at30 = run(30)
            const at15 = run(15)

            expect(at60.ticks).toBeGreaterThanOrEqual(30)
            expect(Math.abs(at30.ticks - at60.ticks)).toBeLessThanOrEqual(2 + 1)
            expect(Math.abs(at15.ticks - at60.ticks)).toBeLessThanOrEqual(6)
            expect(at15.updates).toBeLessThan(at60.updates)
        })

        test('skips several frames when time jumps past them', () => {
            const sprite = createTimedSprite([0, 10, 20, 30])

            sprite.update({ deltaRatio: 25 })

            expect((sprite as any).frameIndex).toBe(2)
        })

        test('carries the extra time over when the animation loops', () => {
            const onFinish = vi.fn()
            const sprite = createTimedSprite([0, 10, 20, 30], onFinish)

            sprite.update({ deltaRatio: 35 })
            expect((sprite as any).frameIndex).toBe(3)

            sprite.update({ deltaRatio: 5 })
            expect(onFinish).toHaveBeenCalledTimes(1)
            expect((sprite as any).frameIndex).toBe(0)
            expect((sprite as any).time).toBe(10)
        })

        test('falls back to one tick without a valid deltaRatio', () => {
            const sprite = createTimedSprite([0, 10])

            sprite.update({ deltaRatio: undefined })

            expect((sprite as any).time).toBe(1)
        })

        test('reads deltaRatio from the tick signal wrapper', async () => {
            const tick = signal({ timestamp: 0, deltaTime: 0, frame: 0, deltaRatio: 1 })
            const sprite = new CanvasSprite()
            const update = vi.spyOn(sprite, 'update').mockImplementation(() => {})

            await sprite.onMount({ props: { context: { tick, app: () => null, globalLoader: new GlobalAssetLoader() } }, propObservables: {} } as any)
            tick.set({ timestamp: 1, deltaTime: 33, frame: 1, deltaRatio: 2 })

            expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ deltaRatio: 2 }))
        })
    })
    describe('freeze', () => {
        // A mounted sprite whose parent container can be frozen
        const mountUnderParent = async (frozen: ReturnType<typeof signal<boolean>>) => {
            const dir = signal('down')
            const sprite = new CanvasSprite()
            const element: any = {
                props: {
                    context: { tick: signal(0), app: () => null, globalLoader: new GlobalAssetLoader() },
                    sheet: { params: { dir: 'down' } },
                },
                propObservables: { sheet: { params: { dir } } },
                parent: { props: {}, propObservables: { freeze: frozen } },
            }
            await sprite.onMount(element)
            sprite.animations.set('stand', {} as any)
            sprite.sheetCurrentAnimation = 'stand'
            const play = vi.spyOn(sprite, 'play').mockImplementation(() => {})
            return { sprite, element, dir, play }
        }

        test('does not replay sheet params while an ancestor is frozen', async () => {
            const frozen = signal(false)
            const { dir, play } = await mountUnderParent(frozen)

            dir.set('left')
            expect(play).toHaveBeenCalledTimes(1)

            frozen.set(true)
            dir.set('up')
            dir.set('right')
            expect(play).toHaveBeenCalledTimes(1)
        })

        test('replays the latest sheet params on unfreeze', async () => {
            const frozen = signal(false)
            const { element, dir, play } = await mountUnderParent(frozen)

            frozen.set(true)
            dir.set('up')
            dir.set('right')
            expect(element.pendingUpdates?.size).toBeGreaterThan(0)

            frozen.set(false)
            element.pendingUpdates?.forEach((apply: () => void) => apply())
            expect(play).toHaveBeenCalledTimes(1)
            expect(play).toHaveBeenLastCalledWith('stand', [expect.objectContaining({ dir: 'right' })])
        })
    })
})

test.each([
    { deltaTime: 1000 / 30, deltaRatio: 2 },
    { type: 'reset' as const, value: { deltaTime: 1000 / 30, deltaRatio: 2 } }
])('sprite animation uses elapsed time for raw and reset signal ticks', (tick) => {
    const sprite = createAnimatedHitboxSprite({ w: 32, h: 32 });
    (sprite as any).currentAnimation.sprites = [
        { time: 0, frameX: 0, frameY: 0 },
        { time: 6 }
    ];
    sprite.update(tick);
    sprite.update(tick);
    sprite.update(tick);
    expect((sprite as any).time).toBeCloseTo(6);
    expect((sprite as any).frameIndex).toBe(1);
    const finished = vi.fn();
    sprite.onFinish = finished;
    sprite.update(tick);
    expect(finished).toHaveBeenCalledOnce();
});
