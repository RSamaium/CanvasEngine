import { cond, Container, h, lazy, mount, signal } from "canvasengine";
import { describe, expect, test, vi } from "vitest";
import { TestBed } from "../../packages/core/testing";

const wait = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

function deferred() {
  let resolve!: (value: any) => void;
  let reject!: (error: any) => void;
  const promise = new Promise<any>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function tracked(x?: number) {
  const mounted = vi.fn();
  const unmounted = vi.fn();
  const Component = (props: any) => {
    mount(() => { mounted(props); return unmounted; });
    return h(Container, { x: x ?? props.x }, ...(props.children ?? []));
  };
  return { Component, mounted, unmounted };
}

const render = async (...children: any[]) => {
  const parent = await TestBed.createComponent(() => h(Container, {}, ...children));
  return () => (parent.componentInstance as any).children.map((child: any) => child.x);
};

describe("lazy", () => {
  test("loads only when shown, once, and forwards props and children", async () => {
    const { Component } = tracked();
    const child = tracked(5);
    const loader = vi.fn(async () => ({ default: Component }));
    const Lazy = lazy(loader);
    const visible = signal(false);
    const xs = await render(cond(visible, () => h(Lazy, { x: 1 }, h(child.Component))));
    expect(loader).not.toHaveBeenCalled();

    visible.set(true);
    await vi.waitFor(() => expect(xs()).toEqual([1]));
    expect(child.mounted).toHaveBeenCalledTimes(1);

    visible.set(false);
    await vi.waitFor(() => expect(xs()).toEqual([]));
    visible.set(true);
    await vi.waitFor(() => expect(xs()).toEqual([1]));
    expect(child.mounted).toHaveBeenCalledTimes(2);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  test("shares the loading and keeps the order of siblings", async () => {
    const load = deferred();
    const loader = vi.fn(() => load.promise);
    const Lazy = lazy(loader);
    const xs = await render(h(Lazy, { x: 1 }), h(Container, { x: 2 }), h(Lazy, { x: 3 }));
    expect(xs()).toEqual([2]);

    load.resolve(tracked().Component);
    await vi.waitFor(() => expect(xs()).toEqual([1, 2, 3]));
    expect(loader).toHaveBeenCalledTimes(1);
  });

  test("replaces the loading component", async () => {
    const load = deferred();
    const loading = tracked(9);
    const Lazy = lazy(() => load.promise, { loading: loading.Component });
    const xs = await render(h(Lazy, { x: 1 }));
    await vi.waitFor(() => expect(xs()).toEqual([9]));

    load.resolve({ default: tracked().Component });
    await vi.waitFor(() => expect(xs()).toEqual([1]));
    expect(loading.unmounted).toHaveBeenCalledTimes(1);
  });

  test("does not appear when hidden while loading", async () => {
    const load = deferred();
    const { Component, mounted } = tracked();
    const loading = tracked(9);
    const Lazy = lazy(() => load.promise, { loading: loading.Component });
    const visible = signal(true);
    const xs = await render(cond(visible, () => h(Lazy, { x: 1 })));
    await vi.waitFor(() => expect(xs()).toEqual([9]));

    visible.set(false);
    load.resolve({ default: Component });
    await wait();
    expect(xs()).toEqual([]);
    expect(mounted).not.toHaveBeenCalled();
    expect(loading.unmounted).toHaveBeenCalledTimes(1);
  });

  test("shows the fallback, then loads again at the next display", async () => {
    const cause = new Error("404");
    const { Component } = tracked();
    const failed = tracked(8);
    const loader = vi.fn().mockRejectedValueOnce(cause).mockResolvedValue({ default: Component });
    const Lazy = lazy(loader, { fallback: failed.Component });
    const visible = signal(true);
    const xs = await render(cond(visible, () => h(Lazy, { x: 1 })));
    await vi.waitFor(() => expect(xs()).toEqual([8]));
    expect(failed.mounted.mock.calls[0][0].error).toBe(cause);

    visible.set(false);
    await vi.waitFor(() => expect(xs()).toEqual([]));
    visible.set(true);
    await vi.waitFor(() => expect(xs()).toEqual([1]));
  });

  test("reports a failure without fallback", async () => {
    const cause = new Error("404");
    const onError = vi.fn();
    lazy(() => Promise.reject(cause))({}).subscribe({ error: onError });
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(onError.mock.calls[0][0].message).toBe("A lazy component failed to load: 404");
    expect(onError.mock.calls[0][0].cause).toBe(cause);
  });

  test("preload loads ahead of time and rejects on failure", async () => {
    const Lazy = lazy(async () => tracked().Component);
    await Lazy.preload();
    const xs = await render(h(Lazy, { x: 1 }));
    expect(xs()).toEqual([1]);

    await expect(lazy(() => Promise.reject(new Error("404"))).preload()).rejects.toThrow("404");
    await expect(lazy(async () => ({}) as any).preload()).rejects.toThrow("does not give a component");
  });
});

describe("components created asynchronously", () => {
  test("a condition drops the element of a branch left while loading", async () => {
    const load = deferred();
    const { Component, mounted } = tracked(1);
    const visible = signal(true);
    const xs = await render(cond(visible, () => load.promise, () => h(Container, { x: 2 })));

    visible.set(false);
    load.resolve(h(Component));
    await wait();
    expect(xs()).toEqual([2]);
    expect(mounted).not.toHaveBeenCalled();
  });
});
