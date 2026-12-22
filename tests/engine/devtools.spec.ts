import { describe, expect, test, vi } from "vitest";
import { getMountedCanvases, onCanvasMount } from "canvasengine";
import { registerMountedCanvas } from "../../packages/core/src/engine/devtools";

describe("mounted canvases", () => {
  test("are listed until they are removed, and announced", () => {
    const listener = vi.fn();
    const stop = onCanvasMount(listener);
    const canvas: any = { element: {}, app: {} };

    const remove = registerMountedCanvas(canvas);
    expect(getMountedCanvases()).toContain(canvas);
    expect(listener).toHaveBeenCalledExactlyOnceWith(canvas);

    remove();
    expect(getMountedCanvases()).not.toContain(canvas);

    stop();
    registerMountedCanvas(canvas)();
    expect(listener).toHaveBeenCalledOnce();
  });
});
