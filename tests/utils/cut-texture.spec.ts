import { ImageSource, Texture } from "pixi.js";
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cutTexture, getMaxTextureSize } from "../../packages/core/src/utils/cutTexture";

const createSource = () => new Texture().source;

describe("cutTexture", () => {
  test("cuts each frame of an image only once", () => {
    const source = createSource();
    const frame = cutTexture(source, 32, 0, 32, 48);

    expect(frame.source).toBe(source);
    expect(frame.frame).toMatchObject({ x: 32, y: 0, width: 32, height: 48 });
    expect(cutTexture(source, 32, 0, 32, 48)).toBe(frame);
    expect(cutTexture(source, 0, 0, 32, 48)).not.toBe(frame);
  });

  test("does not leave more listeners on the image for each sprite", () => {
    const source = createSource();
    cutTexture(source, 0, 0, 16, 16);
    const listeners = source.listenerCount("resize");
    for (let i = 0; i < 50; i++) cutTexture(source, 0, 0, 16, 16);

    expect(source.listenerCount("resize")).toBe(listeners);
  });

  test("cuts again a frame that was destroyed", () => {
    const source = createSource();
    const frame = cutTexture(source, 0, 0, 16, 16);
    frame.destroy();

    expect(cutTexture(source, 0, 0, 16, 16).destroyed).toBe(false);
  });
});

describe('an image too large for the graphics card', () => {
    const createSheet = (width: number, height: number) => {
        const image = document.createElement('canvas')
        image.width = width
        image.height = height
        return new ImageSource({ resource: image })
    }
    const drawImage = vi.fn()

    beforeEach(() => {
        drawImage.mockClear()
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as any)
    })
    afterEach(() => vi.restoreAllMocks())

    test('takes its frames from parts that fit, each copied once', () => {
        const source = createSheet(200, 1000)
        const frames = Array.from({ length: 10 }, (_, row) => [0, 100].map(x => cutTexture(source, x, row * 100, 100, 100, 450))).flat()

        // 4 whole rows of 100 px fit in 450 px: rows 0-3, 4-7 and 8-9
        const parts = [...new Set(frames.map(frame => frame.source))]
        expect(parts.map(part => [part.pixelWidth, part.pixelHeight])).toEqual([[200, 450], [200, 450], [200, 200]])
        expect(drawImage.mock.calls.map(([, x, y]) => [x + 0, y + 0])).toEqual([[0, 0], [0, -400], [0, -800]])
        // Row 5, second column
        expect(frames[11].source).toBe(parts[1])
        expect([frames[11].frame.x, frames[11].frame.y]).toEqual([100, 100])
    })

    test('frees its parts with the image', () => {
        const source = createSheet(200, 1000)
        const part = cutTexture(source, 0, 0, 100, 100, 500).source
        source.destroy()
        expect(part.destroyed).toBe(true)
    })

    test('keeps an image that fits as it is', () => {
        const source = createSheet(200, 400)
        expect(cutTexture(source, 0, 0, 100, 100, 400).source).toBe(source)
        expect(drawImage).not.toHaveBeenCalled()
    })

    test('reads the limit of the renderer', () => {
        expect(getMaxTextureSize({ gl: { MAX_TEXTURE_SIZE: 3379, getParameter: (name: number) => name === 3379 ? 4096 : 0 } } as any)).toBe(4096)
        expect(getMaxTextureSize({ gpu: { device: { limits: { maxTextureDimension2D: 8192 } } } } as any)).toBe(8192)
        expect(getMaxTextureSize(undefined)).toBe(Infinity)
    })
})
