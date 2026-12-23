import { describe, expect, test, vi } from 'vitest';
import { Joystick } from 'canvasengine';

describe('Joystick', () => {
  test('creates a centered layout box by default', () => {
    const joystick = Joystick();
    const [outer, inner] = joystick.props.children;

    expect(joystick.props.width).toBe(140);
    expect(joystick.props.height).toBe(140);
    expect(outer.props.positionType).toBe('absolute');
    expect(inner.props.width).toBe(50);
    expect(inner.props.height).toBe(50);
    expect(inner.props.x).toBe(45);
    expect(inner.props.y).toBe(45);
    expect(inner.props.positionType).toBe('absolute');
  });

  test('preserves explicit layout dimensions', () => {
    const joystick = Joystick({ width: 180, height: 180 });

    expect(joystick.props.width).toBe(180);
    expect(joystick.props.height).toBe(180);
  });

  test('follows the finger that holds it, even outside of the circle, and no other', () => {
    const onChange = vi.fn();
    const onEnd = vi.fn();
    const { props } = Joystick({ onChange, onEnd }) as any;
    const move = (pointerId: number, x: number) => props.globalpointermove({ pointerId, currentTarget: {}, getLocalPosition: () => ({ x, y: 70 }) });

    props.pointerdown({ pointerId: 1 });
    move(1, 400);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ direction: 'right', power: 1 }));

    // Another finger presses then leaves a button
    move(2, 0);
    props.pointerup({ pointerId: 2 });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onEnd).not.toHaveBeenCalled();

    props.pointerupoutside({ pointerId: 1 });
    move(1, 0);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
