import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

/** The real joypad.js, with a simulated gamepad: it only starts where the Gamepad API exists. */
describe('left stick, with joypad.js', () => {
    let gamepad: { index: number; axes: number[]; buttons: any[] };
    let controls: any;
    let held: Record<string, boolean>;
    let presses: Record<string, number>;

    const frames = (count: number) => vi.advanceTimersByTime(count * 16);
    const active = () => Object.keys(held).filter((name) => held[name]).sort();
    const send = (type: string) => window.dispatchEvent(Object.assign(new Event(type), { gamepad }));

    beforeEach(async () => {
        vi.useFakeTimers();
        vi.resetModules();
        gamepad = { index: 0, axes: [0, 0, 0, 0], buttons: [] };
        (navigator as any).getGamepads = () => [gamepad];
        held = {};
        presses = {};
        const { GamepadControls } = await import('../../packages/core/src/directives/GamepadControls');
        controls = new GamepadControls();
        const direction = (bind: string) => ({
            bind,
            keyDown: () => { held[bind] = true; presses[bind] = (presses[bind] ?? 0) + 1; },
            keyUp: () => { held[bind] = false; },
        });
        controls.setInputs({ up: direction('up'), down: direction('down'), left: direction('left'), right: direction('right'), gamepad: { enabled: true } });
        controls.start();
        // joypad.js is still loading: the event must not be lost
        send('gamepadconnected');
        await vi.dynamicImportSettled();
    });

    afterEach(() => {
        send('gamepaddisconnected');
        controls.destroy();
        delete (navigator as any).getGamepads;
        vi.useRealTimers();
    });

    test('holds two directions in a corner, each pressed once for a frame', () => {
        gamepad.axes = [-0.7, -0.7, 0, 0];
        frames(5);
        expect(active()).toEqual(['left', 'up']);
        expect(presses.up).toBe(presses.left);
        expect(presses.left).toBeLessThanOrEqual(6);
    });

    test('releases only the direction left, then all of them', () => {
        gamepad.axes = [0.7, 0.7, 0, 0];
        frames(3);
        gamepad.axes = [0, 0.9, 0, 0];
        frames(3);
        expect(active()).toEqual(['down']);

        gamepad.axes = [0, 0, 0, 0];
        frames(30);
        expect(active()).toEqual([]);
    });

    test('ignores the right stick', () => {
        gamepad.axes = [0, 0, 1, 1];
        frames(5);
        expect(presses).toEqual({});
    });

    test('releases the directions when the gamepad is unplugged', () => {
        gamepad.axes = [1, 0, 0, 0];
        frames(3);
        expect(active()).toEqual(['right']);
        send('gamepaddisconnected');
        expect(active()).toEqual([]);
    });
});
