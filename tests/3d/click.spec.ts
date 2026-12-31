import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { signal } from "canvasengine";
import { Container, EventBoundary, FederatedPointerEvent } from "pixi.js";
import { View3D as PixiView3D } from "@pixi/3d";
import { createComponent } from "../../packages/core/src/engine/reactive";
import "../../packages/3d/src/index";

const LEFT = 0;
const MIDDLE = 1;
const RIGHT = 2;

describe("click on a 3D node", () => {
  let boundary: EventBoundary;
  let view: PixiView3D;
  let parent: any;

  // Pixi's event system (isInteractive...), loaded by any Application, not by bare tests
  beforeAll(() => import("pixi.js/events"));

  beforeEach(() => {
    const stage = new Container();
    view = new PixiView3D({ width: 200, height: 200 });
    view.camera.position.set(0, 0, 5);
    // Picking reads the transforms of the last render, and nothing renders here
    view.camera.getGlobalTransform(view.camera.worldTransform);
    stage.addChild(view);
    boundary = new EventBoundary(stage);
    parent = {
      tag: "View3D",
      componentInstance: { isView3DComponent: true, childTarget3D: view.root, view },
      parent: null,
      props: {},
    };
  });

  /** Mounts a node under `on`, as the engine does. */
  function mount(tag: string, props: Record<string, any>, on = parent) {
    const element: any = createComponent(tag, props);
    element.parent = on;
    element.componentInstance.onMount(element);
    return element;
  }

  const mountCube = (props: Record<string, any>, on = parent) => mount("Mesh3D", { geometry: { type: "cube" }, ...props }, on);

  /** Presses and releases a pointer in the middle of the view, through the events of PixiJS. */
  function press(pointerType: "mouse" | "touch" | "pen", button = LEFT) {
    for (const type of ["pointerdown", "pointerup"]) {
      const event = new FederatedPointerEvent(boundary);
      event.type = type;
      event.pointerId = 1;
      event.pointerType = pointerType;
      event.button = button;
      event.nativeEvent = {} as any;
      event.global.set(100, 100);
      boundary.mapEvent(event);
    }
  }

  test("is called by the left button, a finger and a pen", () => {
    const click = vi.fn();
    mountCube({ click });
    press("mouse", LEFT);
    expect(click).toHaveBeenCalledTimes(1);
    press("touch");
    expect(click).toHaveBeenCalledTimes(2);
    press("pen");
    expect(click).toHaveBeenCalledTimes(3);
    expect(click.mock.calls[0][0].hit3D.point.z).toBeCloseTo(0.5);
  });

  test("is not called by the right nor the middle button", () => {
    const click = vi.fn();
    const rightclick = vi.fn();
    mountCube({ click, rightclick });
    press("mouse", RIGHT);
    press("mouse", MIDDLE);
    expect(click).not.toHaveBeenCalled();
    expect(rightclick).toHaveBeenCalledTimes(1);
  });

  test("is called by an event without a button, as the keyboard sends", () => {
    const click = vi.fn();
    const mesh = mountCube({ click }).componentInstance;
    mesh.emit("pointertap", {});
    expect(click).toHaveBeenCalledTimes(1);
  });

  test("is called on a group, by a press on one of its meshes", () => {
    const click = vi.fn();
    const group = mount("Group3D", { click });
    mountCube({}, group);
    press("touch");
    press("mouse", MIDDLE);
    expect(click).toHaveBeenCalledTimes(1);
  });

  test("leaves every button to pointertap, on the same node", () => {
    const click = vi.fn();
    const pointertap = vi.fn();
    mountCube({ click, pointertap });
    for (const button of [LEFT, MIDDLE, RIGHT]) press("mouse", button);
    expect(pointertap).toHaveBeenCalledTimes(3);
    expect(click).toHaveBeenCalledTimes(1);
  });

  test("calls the new handler only, when it changes", () => {
    const first = vi.fn();
    const second = vi.fn();
    const pointertap = vi.fn();
    const click = signal<any>(first);
    mountCube({ click, pointertap });
    click.set(second);
    press("mouse");
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(pointertap).toHaveBeenCalledTimes(1);
  });

  test.each(["click", "pointertap"])("removes %s without the other one, even with one function for both", (removed) => {
    const handler = vi.fn();
    const mesh = mountCube({ click: handler, pointertap: handler }).componentInstance;
    press("mouse");
    expect(handler).toHaveBeenCalledTimes(2);
    handler.mockClear();
    mesh.onUpdate({ [removed]: undefined });
    press("mouse", LEFT);
    expect(handler).toHaveBeenCalledTimes(1);
    press("mouse", RIGHT);
    expect(handler).toHaveBeenCalledTimes(removed === "click" ? 2 : 1);
  });

  test("leaves no listener on destroy", () => {
    const element = mountCube({ click: () => {}, pointertap: () => {} });
    const mesh = element.componentInstance;
    expect(mesh.listenerCount("pointertap")).toBe(2);
    // Before the node itself is destroyed, which would drop every listener
    let left = -1;
    mesh.onDestroy(parent, () => (left = mesh.listenerCount("pointertap")));
    expect(left).toBe(0);
  });
});
