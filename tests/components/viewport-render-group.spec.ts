import { describe, expect, test } from 'vitest';
import { Container, Viewport, h } from 'canvasengine';
import { updateRenderGroupTransforms } from 'pixi.js';
import { TestBed } from '../../packages/core/testing';

// Not in viewport.spec.ts, which replaces pixi-viewport by a mock
describe('Viewport render group', () => {
    const mount = async () => {
        const element = await TestBed.createComponent(Viewport, { worldWidth: 2000, worldHeight: 2000, screenWidth: 400, screenHeight: 300 }, [
            h(Container, { x: 500, y: 400 })
        ]);
        const { viewport } = element.componentInstance as any;
        return { viewport, child: viewport.children[0] };
    };

    test('moving the camera leaves the transforms of the world untouched', async () => {
        const { viewport, child } = await mount();
        expect(viewport.isRenderGroup).toBe(true);
        expect(child.parentRenderGroup).toBe(viewport.renderGroup);

        updateRenderGroupTransforms(viewport.renderGroup, true);
        const before = child.relativeGroupTransform.clone();
        viewport.moveCorner(120, 80);
        updateRenderGroupTransforms(viewport.renderGroup, true);
        expect(child.relativeGroupTransform.equals(before)).toBe(true);
        expect([before.tx, before.ty]).toEqual([500, 400]);
    });

    test('an element of the world is still placed on the screen with the camera', async () => {
        const { viewport, child } = await mount();
        viewport.moveCorner(120, 80);
        expect(child.getGlobalPosition()).toMatchObject({ x: 380, y: 320 });
        viewport.setZoom(2);
        viewport.moveCorner(100, 100);
        expect(child.getGlobalPosition()).toMatchObject({ x: 800, y: 600 });
    });
});
