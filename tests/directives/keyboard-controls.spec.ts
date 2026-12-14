import { afterEach, describe, expect, test, vi } from 'vitest';
import { KeyboardControls } from '../../packages/core/src/directives/KeyboardControls';

const DOWN = 40;

const key = (type: 'keydown' | 'keyup') => {
    const event: any = new Event(type);
    event.keyCode = DOWN;
    document.dispatchEvent(event);
};

describe('KeyboardControls', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    test('calls keyUp while it is running', () => {
        const keyUp = vi.fn();
        const controls = new KeyboardControls();
        controls.setInputs({ down: { bind: 'down', keyUp } });
        controls.start();

        key('keydown');
        key('keyup');

        expect(keyUp).toHaveBeenCalledTimes(1);
        controls.destroy();
    });

    test('stops listening to the keyboard once destroyed', () => {
        const keyUp = vi.fn();
        const controls = new KeyboardControls();
        controls.setInputs({ down: { bind: 'down', keyUp } });
        controls.start();
        controls.destroy();

        key('keydown');
        key('keyup');

        expect(keyUp).not.toHaveBeenCalled();
    });

    test('removes the very listeners it added on the document', () => {
        const add = vi.spyOn(document, 'addEventListener');
        const remove = vi.spyOn(document, 'removeEventListener');
        const controls = new KeyboardControls();
        controls.setInputs({ down: { bind: 'down' } });
        controls.start();
        controls.destroy();

        for (const type of ['keydown', 'keyup']) {
            const added = add.mock.calls.filter(([name]) => name === type).map(([, handler]) => handler);
            const removed = remove.mock.calls.filter(([name]) => name === type).map(([, handler]) => handler);
            expect(added).toHaveLength(1);
            expect(removed).toEqual(added);
        }
    });

    // RSamaium/CanvasEngine#96: two direction keys held on two axes sent no input at all.
    describe('several keys held', () => {
        const KEYS: Record<string, number> = { up: 38, down: 40, left: 37, right: 39, space: 32 };
        const press = (type: 'keydown' | 'keyup', name: string) => {
            const event: any = new Event(type);
            event.keyCode = KEYS[name];
            document.dispatchEvent(event);
        };
        const step = (controls: KeyboardControls) => (controls as any).preStep();
        const setup = (extra: Record<string, unknown> = {}) => {
            const calls: string[] = [];
            const control = (name: string) => ({ bind: name, repeat: true, keyDown: () => calls.push(name) });
            const controls = new KeyboardControls();
            controls.setInputs({
                up: control('up'),
                down: control('down'),
                left: control('left'),
                right: control('right'),
                action: { bind: 'space', keyDown: () => calls.push('action') },
                ...extra,
            } as any);
            controls.start();
            return { controls, calls };
        };

        test('applies both directions of a diagonal', () => {
            const { controls, calls } = setup();
            press('keydown', 'up');
            press('keydown', 'left');
            step(controls);
            expect(calls.sort()).toEqual(['left', 'up']);
            controls.destroy();
        });

        test('applies the other controls held while moving', () => {
            const { controls, calls } = setup();
            press('keydown', 'right');
            press('keydown', 'space');
            step(controls);
            step(controls);
            // right repeats, action (no repeat) once
            expect(calls.sort()).toEqual(['action', 'right', 'right']);
            controls.destroy();
        });

        test('a control bound to the diagonal replaces its two directions', () => {
            const upLeft = vi.fn();
            const { controls, calls } = setup({ upLeft: { bind: 'up_left', repeat: true, keyDown: upLeft } });
            press('keydown', 'up');
            press('keydown', 'left');
            step(controls);
            step(controls);
            expect(upLeft).toHaveBeenCalledTimes(2);
            expect(calls).toEqual([]);

            // one key released: back to the direction still held
            press('keyup', 'left');
            step(controls);
            expect(calls).toEqual(['up']);
            expect(upLeft).toHaveBeenCalledTimes(2);
            controls.destroy();
        });

        test('a control bound to the diagonal without repeat runs once per diagonal', () => {
            const upLeft = vi.fn();
            const { controls } = setup({ upLeft: { bind: 'up_left', keyDown: upLeft } });
            press('keydown', 'up');
            press('keydown', 'left');
            step(controls);
            step(controls);
            expect(upLeft).toHaveBeenCalledTimes(1);
            press('keyup', 'left');
            step(controls);
            press('keydown', 'left');
            step(controls);
            expect(upLeft).toHaveBeenCalledTimes(2);
            controls.destroy();
        });
    });
});

