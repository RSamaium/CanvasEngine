import { describe, expect, test, vi } from 'vitest';
import { Button } from 'canvasengine';

describe('Button', () => {
  test('overlays default background and text inside the button box', () => {
    const button = Button({
      shape: 'circle',
      width: 68,
      height: 68,
      text: 'A',
    });
    const [background, label] = button.props.children;

    expect(button.props.width).toBe(68);
    expect(button.props.height).toBe(68);
    expect(button.props.display).toBe('flex');
    expect(button.props.justifyContent).toBe('center');
    expect(button.props.alignItems).toBe('center');
    expect(background.props.positionType).toBe('absolute');
    expect(background.props.x).toBe(0);
    expect(background.props.y).toBe(0);
    expect(label.props.text).toBe('A');
  });

  const held = () => {
    const applyControl = vi.fn(async () => {});
    const click = vi.fn();
    const button = Button({ controls: { applyControl } as any, controlName: 'jump', click });
    return { applyControl, click, props: button.props as Record<string, (event: any) => Promise<void>> };
  };

  test('presses its control once for one touch', async () => {
    const { applyControl, click, props } = held();
    await props.pointerdown({});
    await props.pointerup({});
    await props.pointertap({});
    expect(applyControl.mock.calls).toEqual([['jump', true], ['jump', false]]);
    expect(click).toHaveBeenCalledTimes(1);
  });

  test('releases its control when the finger is lifted outside', async () => {
    const { applyControl, props } = held();
    await props.pointerdown({});
    props.pointerleave({});
    expect(applyControl.mock.calls).toEqual([['jump', true]]);
    await props.pointerupoutside({});
    await props.pointerup({});
    expect(applyControl.mock.calls).toEqual([['jump', true], ['jump', false]]);
  });
});
