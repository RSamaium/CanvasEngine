import { Circle, Container, DOMElement, h, Rect, signal } from "canvasengine";
import { describe, expect, test, vi } from "vitest";
import { TestBed } from "../../packages/core/testing";

describe("numeric props given as text", () => {
  test("a shape is placed and drawn like with numbers", async () => {
    const element = await TestBed.createComponent(() =>
      h(Rect as any, { x: "10", y: "5", width: "20", height: "30", color: "red" })
    );
    const instance = element.componentInstance as any;

    await vi.waitFor(() => expect(instance.getLocalBounds().width).toBe(20));
    expect(instance.getLocalBounds().height).toBe(30);
    expect(instance.x).toBe(10);
    expect(instance.y).toBe(5);
  });

  test("signals holding text are converted too", async () => {
    const x = signal<any>("10");
    const width = signal<any>("20");
    const element = await TestBed.createComponent(() =>
      h(Rect as any, { x, width, height: 30, color: "red" })
    );
    const instance = element.componentInstance as any;
    await vi.waitFor(() => expect(instance.getLocalBounds().width).toBe(20));
    expect(instance.x).toBe(10);

    x.set("15");
    width.set("40");

    expect(instance.x).toBe(15);
    await vi.waitFor(() => expect(instance.getLocalBounds().width).toBe(40));
  });

  test("a circle radius is converted", async () => {
    const element = await TestBed.createComponent(() =>
      h(Circle as any, { radius: "10", color: "red" })
    );
    const instance = element.componentInstance as any;
    await vi.waitFor(() => expect(instance.getLocalBounds().width).toBe(20));
    expect(instance.getLocalBounds().x).toBe(-10);
  });

  test("a single scale value applies to both axes", async () => {
    const element = await TestBed.createComponent(() => h(Container, { scale: "2" } as any));
    const { scale } = element.componentInstance as any;
    expect([scale.x, scale.y]).toEqual([2, 2]);
  });

  test("percentages and HTML attributes are kept", () => {
    const props = { width: "50%", x: "10" };
    const element = h(Container, props as any) as any;
    expect(element.props.width).toBe("50%");
    expect(props.x).toBe("10");

    const html = h(DOMElement as any, { element: "canvas", width: "100" }) as any;
    expect(html.props.width).toBe("100");
  });
});
