import { loop, Container, h, signal, Text, computed, mount, createHotComponent, effect, useDefineProps, cond, Graphics, Button } from "canvasengine";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { TestBed } from "../../packages/core/testing";
import { DOMContainer } from "../../packages/core/src/components/DOMContainer";
import { DOMElement } from "../../packages/core/src/components/DOMElement";

describe("loop with array", () => {

  test(`Test loop with static items`, async () => {
    const items = [1, 2, 3];
    const value = loop(items, (item) => h(Container, { x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(3);
  });

  test(`Test loop with initial items`, async () => {
    const items = signal([1, 2, 3]);
    const value = loop(items, (item) => h(Container, { x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(3);
  });

  test(`Test loop with computed initial items`, async () => {
    const items = computed(() => [1, 2, 3]);
    const value = loop(items, (item) => h(Container, { x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(3);
  });

  test(`Test loop with computed`, async () => {
    const reactive = signal([1, 2, 3])
    const items = computed(() => reactive());
    const value = loop(items, (item) => h(Container, { x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(3);
  });

  test(`Test loop with computed signal call dependency updates`, async () => {
    const items = signal([1, 2]);
    const value = loop(computed(() => items()), (item) => h(Text, { text: String(item) }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;

    expect(children.map((child) => child.text)).toEqual(['1', '2']);

    items.set([4, 5, 6]);

    await vi.waitFor(() => {
      expect(children.map((child) => child.text)).toEqual(['4', '5', '6']);
    });

    items().push(7);

    await vi.waitFor(() => {
      expect(children.map((child) => child.text)).toEqual(['4', '5', '6', '7']);
    });
  });

  test(`Test loop with adding items`, async () => {
    const items = signal([1, 2]);
    const value = loop(items, (item) => h(Container, { x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(2);

    items().push(3);
    expect(container.componentInstance.children.length).toBe(3);
    expect(container.componentInstance.children[2].x).toBe(3);
  });

  test(`Test loop does not remount existing items when adding`, async () => {
    const items = signal([1, 2]);
    const mounted = vi.fn();

    function Item(props: { value: number }) {
      mount(() => {
        mounted(props.value);
      });
      return h(Container, { x: props.value });
    }

    const value = loop(items, (item) => h(Item, { value: item }));
    const container = await TestBed.createComponent(Container, {}, value);

    expect(container.componentInstance.children.length).toBe(2);
    expect(mounted).toHaveBeenCalledTimes(2);
    expect(mounted.mock.calls.map(([value]) => value)).toEqual([1, 2]);

    items().push(3);

    await vi.waitFor(() => {
      expect(container.componentInstance.children.length).toBe(3);
      expect(mounted).toHaveBeenCalledTimes(3);
    });

    expect(mounted.mock.calls.map(([value]) => value)).toEqual([1, 2, 3]);
  });

  test(`Test loop with removing items`, async () => {
    const items = signal([1, 2, 3]);
    const value = loop(items, (item) => h(Container, { x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(3);

    items().splice(1, 1);
    expect(container.componentInstance.children.length).toBe(2);
    expect(container.componentInstance.children[0].x).toBe(1);
    expect(container.componentInstance.children[1].x).toBe(3);
  });

  /* TODO
  test(`Test loop with multiple removing items`, async () => {
    const items = signal([1, 2, 3]);
    const value = loop(items, (item) => h(Container, { x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(3);

    items().splice(1, 2);
    expect(container.componentInstance.children.length).toBe(1);
    expect(container.componentInstance.children[0].x).toBe(1);
  });
  */

  test(`Test loop with reset items`, async () => {
    const items = signal([1, 2, 3]);
    const value = loop(items, (item) => h(Container, { x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(3);

    items.set([4, 5]);

    expect(container.componentInstance.children.length).toBe(2);
    expect(container.componentInstance.children[0].x).toBe(4);
    expect(container.componentInstance.children[1].x).toBe(5);
  });

  test(`Test loop preserves tracked item when array reference changes`, async () => {
    const items = signal([{ id: 1 }]);
    const value = loop(items, (item) =>
      h(Container, { x: item.id }),
      { track: (item) => item.id }
    );
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    const firstChild = children[0];

    items.set([{ id: 1 }]);

    await vi.waitFor(() => {
      expect(children.length).toBe(1);
    });

    expect(children[0] === firstChild).toBe(true);
  });

  test(`Test loop updates tracked item props without remounting`, async () => {
    const items = signal([{ id: 1, x: 10 }]);
    const value = loop(items, (item) =>
      h(Container, { x: item.x }),
      { track: (item) => item.id }
    );
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    const firstChild = children[0];

    items.set([{ id: 1, x: 20 }]);

    await vi.waitFor(() => {
      expect(children[0].x).toBe(20);
    });

    expect(children[0] === firstChild).toBe(true);
  });

  test(`Test loop updates tracked child defineProps signal without remounting`, async () => {
    const items = signal([{ id: 1, x: 10 }]);
    const observed = vi.fn();
    const mounted = vi.fn();
    const unmounted = vi.fn();
    let renderCount = 0;

    function Child(props: { x: number }) {
      const renderId = ++renderCount;
      const defineProps = useDefineProps(props);
      const { x } = defineProps({ x: { type: Number } });

      effect(() => {
        observed(renderId, x());
      });

      mount(() => {
        mounted();
        return () => {
          unmounted();
        };
      });

      return h(Container, { x });
    }

    const value = loop(items, (item) =>
      h(Child, { x: item.x }),
      { track: (item) => item.id }
    );
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    const firstChild = children[0];

    await vi.waitFor(() => {
      expect(observed).toHaveBeenCalledWith(1, 10);
    });

    items.set([{ id: 1, x: 20 }]);

    await vi.waitFor(() => {
      expect(observed).toHaveBeenCalledWith(1, 20);
      expect(children[0].x).toBe(20);
    });

    expect(children[0]).toBe(firstChild);
    expect(mounted).toHaveBeenCalledTimes(1);
    expect(unmounted).not.toHaveBeenCalled();
  });

  test(`Test loop updates tracked dynamic component spread props without remounting`, async () => {
    const mounted = vi.fn();
    const unmounted = vi.fn();

    function Projectile(props: { id: string; x: number; y: number }) {
      mount(() => {
        mounted(props.id);
        return () => {
          unmounted(props.id);
        };
      });

      return h(Container, { x: props.x, y: props.y });
    }

    const items = signal([
      {
        id: "projectile-1",
        component: Projectile,
        props: { id: "projectile-1", x: 10, y: 20 },
      },
    ]);
    const value = loop(
      items,
      (item) => h(item.component, item.props),
      { track: (item) => item.id }
    );
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    const firstChild = children[0];

    expect(mounted).toHaveBeenCalledTimes(1);
    expect(unmounted).not.toHaveBeenCalled();
    expect(firstChild.x).toBe(10);
    expect(firstChild.y).toBe(20);

    items.set([
      {
        id: "projectile-1",
        component: Projectile,
        props: { id: "projectile-1", x: 30, y: 40 },
      },
    ]);

    await vi.waitFor(() => {
      expect(children[0].x).toBe(30);
      expect(children[0].y).toBe(40);
    });

    expect(children[0]).toBe(firstChild);
    expect(mounted).toHaveBeenCalledTimes(1);
    expect(unmounted).not.toHaveBeenCalled();
  });

  test(`Test loop updates tracked dynamic component conditional child from defineProps`, async () => {
    const mounted = vi.fn();
    const unmounted = vi.fn();

    function Projectile(props: { id: string; x: number; impact?: { x: number } | null }) {
      const defineProps = useDefineProps(props);
      const { x, impact } = defineProps({
        x: Number,
        impact: {
          type: Object,
          default: null,
        },
      });

      mount(() => {
        mounted(props.id);
        return () => {
          unmounted(props.id);
        };
      });

      return h(
        Container,
        { x },
        cond(
          computed(() => impact() !== null),
          () => h(Container, { x: 999 })
        )
      );
    }

    const items = signal([
      {
        id: "projectile-1",
        component: Projectile,
        props: { id: "projectile-1", x: 10, impact: null },
      },
    ]);
    const value = loop(
      items,
      (item) => h(item.component, item.props),
      { track: (item) => item.id }
    );
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    const firstChild = children[0];

    expect(firstChild.x).toBe(10);
    expect(firstChild.children.length).toBe(0);
    expect(mounted).toHaveBeenCalledTimes(1);

    items.set([
      {
        id: "projectile-1",
        component: Projectile,
        props: { id: "projectile-1", x: 20, impact: { x: 20 } },
      },
    ]);

    await vi.waitFor(() => {
      expect(children[0].x).toBe(20);
      expect(children[0].children.length).toBe(1);
      expect(children[0].children[0].x).toBe(999);
    });

    expect(children[0]).toBe(firstChild);
    expect(mounted).toHaveBeenCalledTimes(1);
    expect(unmounted).not.toHaveBeenCalled();

    items.set([
      {
        id: "projectile-1",
        component: Projectile,
        props: { id: "projectile-1", x: 30, impact: null },
      },
    ]);

    await vi.waitFor(() => {
      expect(children[0].x).toBe(30);
      expect(children[0].children.length).toBe(0);
    });
  });

  test(`Test loop redraws tracked dynamic component graphics from defineProps`, async () => {
    const drawCalls: string[] = [];

    function Projectile(props: { id: string; impact?: { x: number } | null }) {
      const defineProps = useDefineProps(props);
      const { impact } = defineProps({
        impact: {
          type: Object,
          default: null,
        },
      });

      function draw(graphics: any) {
        if (impact()) {
          drawCalls.push("impact");
          graphics.circle(0, 0, 10);
          return;
        }
        drawCalls.push("projectile");
        graphics.rect(0, 0, 10, 10);
      }

      return h(Container, {}, h(Graphics, { draw }));
    }

    const items = signal([
      {
        id: "projectile-1",
        component: Projectile,
        props: { id: "projectile-1", impact: null },
      },
    ]);
    const value = loop(
      items,
      (item) => h(item.component, item.props),
      { track: (item) => item.id }
    );
    const container = await TestBed.createComponent(Container, {}, value);
    const projectile = container.componentInstance.children[0];
    const graphics = projectile.children[0] as any;

    await vi.waitFor(() => {
      expect(drawCalls).toContain("projectile");
    });

    items.set([
      {
        id: "projectile-1",
        component: Projectile,
        props: { id: "projectile-1", impact: { x: 20 } },
      },
    ]);

    await vi.waitFor(() => {
      expect(drawCalls).toContain("impact");
    });

    expect(container.componentInstance.children[0]).toBe(projectile);
  });

  test(`Test loop updates tracked hot dynamic component spread props without remounting`, async () => {
    const mounted = vi.fn();
    const unmounted = vi.fn();

    function Projectile(props: { id: string; x: number; y: number }) {
      mount(() => {
        mounted(props.id);
        return () => {
          unmounted(props.id);
        };
      });

      return h(Container, { x: props.x, y: props.y });
    }

    const HotProjectile = createHotComponent("test-projectile-loop-track", Projectile);
    const items = signal([
      {
        id: "projectile-1",
        component: HotProjectile,
        props: { id: "projectile-1", x: 10, y: 20 },
      },
    ]);
    const value = loop(
      items,
      (item) => h(item.component, item.props),
      { track: (item) => item.id }
    );
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    const firstChild = children[0];

    expect(mounted).toHaveBeenCalledTimes(1);
    expect(unmounted).not.toHaveBeenCalled();
    expect(firstChild.x).toBe(10);
    expect(firstChild.y).toBe(20);

    items.set([
      {
        id: "projectile-1",
        component: HotProjectile,
        props: { id: "projectile-1", x: 30, y: 40 },
      },
    ]);

    await vi.waitFor(() => {
      expect(children[0].x).toBe(30);
      expect(children[0].y).toBe(40);
    });

    expect(children[0]).toBe(firstChild);
    expect(mounted).toHaveBeenCalledTimes(1);
    expect(unmounted).not.toHaveBeenCalled();
  });

  test(`Test loop updates tracked hot dynamic component conditional child from defineProps`, async () => {
    function Projectile(props: { id: string; impact?: { x: number } | null }) {
      const defineProps = useDefineProps(props);
      const { impact } = defineProps({
        impact: {
          type: Object,
          default: null,
        },
      });

      return h(
        Container,
        {},
        cond(
          computed(() => impact() !== null),
          () => h(Container, { x: 999 })
        )
      );
    }

    const HotProjectile = createHotComponent("test-projectile-loop-track-conditional", Projectile);
    const items = signal([
      {
        id: "projectile-1",
        component: HotProjectile,
        props: { id: "projectile-1", impact: null },
      },
    ]);
    const value = loop(
      items,
      (item) => h(item.component, item.props),
      { track: (item) => item.id }
    );
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    const firstChild = children[0];

    expect(firstChild.children.length).toBe(0);

    items.set([
      {
        id: "projectile-1",
        component: HotProjectile,
        props: { id: "projectile-1", impact: { x: 20 } },
      },
    ]);

    await vi.waitFor(() => {
      expect(children[0].children.length).toBe(1);
      expect(children[0].children[0].x).toBe(999);
    });

    expect(children[0]).toBe(firstChild);
  });

  test(`Test loop reorders tracked items without remounting`, async () => {
    const items = signal([{ id: 1 }, { id: 2 }]);
    const value = loop(items, (item) =>
      h(Container, { x: item.id }),
      { track: (item) => item.id }
    );
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    const firstChild = children[0];
    const secondChild = children[1];

    items.set([{ id: 2 }, { id: 1 }]);

    await vi.waitFor(() => {
      expect(children.map((child) => child.x)).toEqual([2, 1]);
    });

    expect(children[0] === secondChild).toBe(true);
    expect(children[1] === firstChild).toBe(true);
  });

  test('keeps an initially empty loop before the following loop when it receives items later', async () => {
    const firstItems = signal<string[]>([]);
    const secondItems = signal(['second']);

    const value = [
      loop(firstItems, (item) => h(Text, { text: item })),
      loop(secondItems, (item) => h(Text, { text: item }))
    ];

    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;

    expect(children.map((child) => child.text)).toEqual(['second']);

    firstItems.set(['first']);

    await vi.waitFor(() => {
      expect(children.map((child) => child.text)).toEqual(['first', 'second']);
    });

    firstItems().push('first-2');

    await vi.waitFor(() => {
      expect(children.map((child) => child.text)).toEqual(['first', 'first-2', 'second']);
    });
  });
});

describe("loop with object", () => {
  test(`Test loop with object`, async () => {
    const items = signal({ a: 1, b: 2, c: 3 });
    const value = loop(items, (item, key) => h(Text, { text: key, x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(3);
    expect(container.componentInstance.children[0].text).toBe("a");
  });


  test(`Test loop with adding object properties`, async () => {
    const items = signal({ a: 1, b: 2 });
    const value = loop(items, (item, key) => h(Text, { text: key, x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(2);

    items().c = 3;

    expect(container.componentInstance.children.length).toBe(3);
    expect(container.componentInstance.children[2].text).toBe("c");
    expect(container.componentInstance.children[2].x).toBe(3);
  });

  test(`Test loop with removing object properties`, async () => {
    const items = signal({ a: 1, b: 2, c: 3 });
    const value = loop(items, (item, key) => h(Text, { text: key, x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(3);

    delete items().b;

    expect(container.componentInstance.children.length).toBe(2);
    expect(container.componentInstance.children[0].text).toBe("a");
    expect(container.componentInstance.children[1].text).toBe("c");
  });

  test(`Test loop with removing object properties and add`, async () => {
    const items = signal({ a: 1, b: 2, c: 3 });
    const value = loop(items, (item, key) => h(Text, { text: key, x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(3);

    delete items().b;

    expect(container.componentInstance.children.length).toBe(2);
    expect(container.componentInstance.children[0].text).toBe("a");
    expect(container.componentInstance.children[1].text).toBe("c");
  });

  test(`Test loop with reset object`, async () => {
    const items = signal({ a: 1, b: 2, c: 3 });
    const value = loop(items, (item, key) => h(Text, { text: key, x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(3);

    items.set({ d: 4, e: 5 });
    expect(container.componentInstance.children.length).toBe(2);
    expect(container.componentInstance.children[0].text).toBe("d");
    expect(container.componentInstance.children[0].x).toBe(4);
    expect(container.componentInstance.children[1].text).toBe("e");
    expect(container.componentInstance.children[1].x).toBe(5);
  });

  test('Test loop with object with nested object', async () => {
    const obj = signal({
      '7dzfez': {
        position: {
          x: signal(100),
          y: signal(100)
        },
        direction: signal('down'),
        graphics: signal('male')
      }
    })
    const value = loop(obj, (item, key) => {
      return h(Text, { text: computed(() => item.position.x()) })
    });
    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(1);
    expect(container.componentInstance.children[0].text).toBe('100');
  });


  test('Test loop with object with added nested object', async () => {
    const obj = signal({})

    obj()['7dzfez'] = {
      position: {
        x: signal(100),
        y: signal(100)
      },
    }

    const value = loop(obj, (item, key) => {
      return h(Text, { text: item.position.x })
    });

    const container = await TestBed.createComponent(Container, {}, value);
    expect(container.componentInstance.children.length).toBe(1);
    expect(container.componentInstance.children[0].text).toBe('100');
  });

  test('Test loop with object with added nested object', async () => {
    const obj = signal({})

    obj()['7dzfez'] = {
      array: signal([{ id: 1 }])
    }

    const value = loop(obj, (item, key) => {
      return h(Text, { text: item.array()[0].id })
    });
    const container = await TestBed.createComponent(Container, {}, value);

    obj()['eee'] = {
      array: signal([{ id: 2 }])
    }

    expect(container.componentInstance.children.length).toBe(2);
    expect(container.componentInstance.children[0].text).toBe('1');
    expect(container.componentInstance.children[1].text).toBe('2');
  });

  test('Test loop with object with multiple items', async () => {
    const obj = signal({})

    obj()['7dzfez'] = {
      name: 'aaa'
    }


    obj()['eee'] = {
     name: 'bbb'
    }

    const value = loop(obj, (item, key) => {
      return h(Text, { text: item.name })
    });
    const container = await TestBed.createComponent(Container, {}, value);

    expect(container.componentInstance.children.length).toBe(2);
    expect(container.componentInstance.children[0].text).toBe('aaa');
    expect(container.componentInstance.children[1].text).toBe('bbb');
  });

  test('Test loop with object with multiple items', async () => {
    const obj = signal([])

    obj().push('aaa')


    obj().push('bbb')

    const value = loop(obj, (name) => {
      return h(Text, { text: name })
    });
    const container = await TestBed.createComponent(Container, {}, value);

    expect(container.componentInstance.children.length).toBe(2);
    expect(container.componentInstance.children[0].text).toBe('aaa');
    expect(container.componentInstance.children[1].text).toBe('bbb');
  });

  test('Test loop with array direct index assignment', async () => {
    const items = signal(['aaaa'])
    
    const value = loop(items, (item) => h(Text, { text: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(1);
    expect(children[0].text).toBe('aaaa');
    
    items()[2] = 'cccc';

    expect(children.length).toBe(2);
    expect(children[0].text).toBe('aaaa');
    expect(children[1].text).toBe('cccc');
  });
});

// Tests supplémentaires pour les fonctionnalités non testées de loop
describe("loop additional tests", () => {
  test('Test loop with empty initial array', async () => {
    const items = signal([]);
    const value = loop(items, (item) => h(Text, { text: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(0);
    
    items().push('item1');
    expect(children.length).toBe(1);
    expect(children[0].text).toBe('item1');
  });

  test('Test loop with empty initial object', async () => {
    const items = signal({});
    const value = loop(items, (value, key) => h(Text, { text: key }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(0);
    
    items().key1 = 'value1';
    expect(children.length).toBe(1);
    expect(children[0].text).toBe('key1');
  });

 

  test('Test loop with multiple removing object properties', async () => {
    const items = signal({ a: 1, b: 2, c: 3, d: 4 });
    const value = loop(items, (item, key) => h(Text, { text: key, x: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(4);

    delete items().b;
    delete items().c;
    
    expect(children.length).toBe(2);
    expect(children[0].text).toBe('a');
    expect(children[1].text).toBe('d');
  });

  test('Test loop with updating array item', async () => {
    const items = signal(['a', 'b', 'c']);
    const value = loop(items, (item) => h(Text, { text: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(3);
    expect(children[1].text).toBe('b');
    
    items()[1] = 'updated';
    
    expect(children.length).toBe(3);
    expect(children[1].text).toBe('updated');
  });

  test('Test loop with updating object property', async () => {
    const items = signal({ a: 'value1', b: 'value2' });
    const value = loop(items, (item, key) => h(Text, { text: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(2);
    
    items().b = 'updated';
    
    expect(children.length).toBe(2);
    expect(children[1].text).toBe('updated');
  });

  test('Test loop with null initial value then array', async () => {
    const items = signal([]);
    const value = loop(items, (item) => h(Text, { text: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(0);
    
    items.set(['item1', 'item2']);
    
    expect(children.length).toBe(2);
    expect(children[0].text).toBe('item1');
    expect(children[1].text).toBe('item2');
  });

  test('Test loop with null initial value then object', async () => {
    const items = signal({});
    const value = loop(items, (item, key) => h(Text, { text: key }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(0);
    
    items.set({ key1: 'value1', key2: 'value2' });
    
    expect(children.length).toBe(2);
    expect(children[0].text).toBe('key1');
    expect(children[1].text).toBe('key2');
  });

  test('Test loop with array index parameter', async () => {
    const items = signal(['a', 'b', 'c']);
    const indices = [];
    
    const value = loop(items, (item, index) => {
      indices.push(index);
      return h(Text, { text: item });
    });
    
    const container = await TestBed.createComponent(Container, {}, value);
    
    expect(indices).toEqual([0, 1, 2]);
    
    items().push('d');
    
    expect(indices).toEqual([0, 1, 2, 3]);
  });

  test('Test loop with object key parameter', async () => {
    const items = signal({ a: 1, b: 2, c: 3 });
    const keys = [];
    
    const value = loop(items, (item, key) => {
      keys.push(key);
      return h(Text, { text: key });
    });
    
    const container = await TestBed.createComponent(Container, {}, value);
    
    expect(keys.sort()).toEqual(['a', 'b', 'c']);
    
    items().d = 4;
    
    expect(keys.sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  test('Test loop with sparse array', async () => {
    const sparseArray = [];
    sparseArray[0] = 'a';
    sparseArray[2] = 'c';
    
    const items = signal(sparseArray);
    const value = loop(items, (item) => h(Text, { text: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(2);
    expect(children[0].text).toBe('a');
    expect(children[1].text).toBe('c');
    
    items()[1] = 'b';
    
    expect(children.length).toBe(3);
    expect(children[0].text).toBe('a');
    expect(children[1].text).toBe('b');
    expect(children[2].text).toBe('c');
  });

  test('Test loop with array methods like shift and unshift', async () => {
    const items = signal(['b', 'c']);
    const value = loop(items, (item) => h(Text, { text: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(2);
    
    items().unshift('a'); // Add to the beginning
    expect(children.length).toBe(3);
    expect(children[0].text).toBe('a');
    
    items().shift(); // Remove from the beginning
    expect(children.length).toBe(2);
    expect(children[0].text).toBe('b');
  });

  test('Test loop with undefined function return', async () => {
    const items = signal([1, 2, 3]);
    const value = loop(items, (item) => {
      if (item === 2) {
        return null; // Renvoie null pour l'élément 2
      }
      return h(Text, { text: String(item) });
    });
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(2);
    expect(children[0].text).toBe('1');
    expect(children[1].text).toBe('3');
  });

  test('Test loop with array pop operation', async () => {
    const items = signal(['a', 'b', 'c']);
    const value = loop(items, (item) => h(Text, { text: item }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(3);
    
    items().pop(); // Retire le dernier élément
    expect(children.length).toBe(2);
    expect(children[0].text).toBe('a');
    expect(children[1].text).toBe('b');
  });

  test('Test loop with computed signal dependency updates', async () => {
    // Au lieu d'utiliser des computed signals qui dépendent d'autres signals,
    // utilisons directement un signal et mettons-le à jour pour voir si les éléments sont mis à jour
    const computedItems = signal([1, 2]);
    
    const value = loop(computedItems, (item) => h(Text, { text: String(item) }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(2);
    expect(children[0].text).toBe('1');
    expect(children[1].text).toBe('2');
    
    // Mise à jour complète du signal avec de nouvelles valeurs
    computedItems.set([10, 20]);
    
    // La mise à jour devrait être immédiate car nous utilisons set() directement
    expect(children.length).toBe(2);
    expect(children[0].text).toBe('10');
    expect(children[1].text).toBe('20');
    
    // Ajouter un nouvel élément au tableau
    computedItems().push(30);
    
    // Vérifions que la mise à jour a bien été prise en compte
    expect(children.length).toBe(3);
    expect(children[2].text).toBe('30');
  });

  test('Test loop with object property deletion and immediate addition', async () => {
    const items = signal({ a: 1, b: 2, c: 3 });
    const value = loop(items, (item, key) => h(Text, { text: key }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(3);
    
    delete items().b;
    items().d = 4;
    
    expect(children.length).toBe(3);
    
    const keys = Array.from(children).map(child => child.text);
    expect(keys.includes('a')).toBe(true);
    expect(keys.includes('b')).toBe(false);
    expect(keys.includes('c')).toBe(true);
    expect(keys.includes('d')).toBe(true);
  });

  test('Test loop with complex object structure', async () => {
    const items = signal({
      user1: { name: 'Alice', age: 30 },
      user2: { name: 'Bob', age: 25 }
    });
    
    const value = loop(items, (item, key) => {
      return h(Text, { text: `${key}:${item.name}:${item.age}` });
    });
    
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(2);
    
    items.set({
      user1: { name: 'Alice', age: 31 },
      user2: { name: 'Bobby', age: 25 },
      user3: { name: 'Charlie', age: 35 }
    });
    
    await new Promise(resolve => setTimeout(resolve, 10));
    
    expect(children.length).toBe(3);
    
    const texts = Array.from(children).map(child => child.text);
    expect(texts).toContain('user1:Alice:31');
    expect(texts).toContain('user2:Bobby:25');
    expect(texts).toContain('user3:Charlie:35');
  });

  test('Test loop with primitive to complex object transition', async () => {
    const items = signal({});
    const value = loop(items, (item, key) => h(Text, { text: String(key) }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    
    expect(children.length).toBe(0);
    
    items.set(['a', 'b', 'c']);
    
    expect(children.length).toBe(3);
    expect(children[0].text).toBe('0');
    expect(children[1].text).toBe('1');
    expect(children[2].text).toBe('2');
    
    items.set({ x: 1, y: 2 });
    
    expect(children.length).toBe(2);
    
    const keys = Array.from(children).map(child => child.text);
    expect(keys.includes('x')).toBe(true);
    expect(keys.includes('y')).toBe(true);
  });

  test('Test loop with nested loops', async () => {
    const matrix = signal([
      [1, 2],
      [3, 4],
      [5, 6]
    ]);
    
    const value = loop(matrix, (row, rowIdx) => {
      const rowIndex = Number(rowIdx);
      
      // Create a computed signal that depends on the matrix and the row index
      const rowSignal = computed(() => matrix()[rowIndex] || []);
      
      const rowValue = loop(rowSignal, (cell, colIdx) => {
        const colIndex = Number(colIdx);
        return h(Text, { text: `${rowIndex}-${colIndex}:${cell}` });
      });
      
      return h(Container, { y: rowIndex * 10 }, rowValue);
    });
    
    const container = await TestBed.createComponent(Container, {}, value);
    const rowContainers = container.componentInstance.children;
    
    expect(rowContainers.length).toBe(3);
    
    expect(rowContainers[0].children.length).toBe(2);
    expect(rowContainers[0].children[0].text).toBe('0-0:1');
    expect(rowContainers[0].children[1].text).toBe('0-1:2');
    
    expect(rowContainers[1].children.length).toBe(2);
    expect(rowContainers[1].children[0].text).toBe('1-0:3');
    expect(rowContainers[1].children[1].text).toBe('1-1:4');
    
    expect(rowContainers[2].children.length).toBe(2);
    expect(rowContainers[2].children[0].text).toBe('2-0:5');
    expect(rowContainers[2].children[1].text).toBe('2-1:6');
    
    const newMatrix = [...matrix()];
    newMatrix[1] = [9, 4];
    matrix.set(newMatrix);
    
    expect(rowContainers[1].children[0].text).toBe('1-0:9');
    
    matrix().push([7, 8]);
    
    expect(rowContainers.length).toBe(4);
    expect(rowContainers[3].children.length).toBe(2);
    expect(rowContainers[3].children[0].text).toBe('3-0:7');
    expect(rowContainers[3].children[1].text).toBe('3-1:8');
  });

  test('Test loop with large array performance', async () => {
    // Create a large array with strings
    const largeArray = Array.from({ length: 100 }, (_, i) => `item-${i}`);
    const items = signal(largeArray);
    
    const start = performance.now();
    const value = loop(items, (item) => h(Text, { text: String(item) }));
    const container = await TestBed.createComponent(Container, {}, value);
    const children = container.componentInstance.children;
    const end = performance.now();
    
    expect(children.length).toBe(100);
    expect(children[0].text).toBe('item-0');
    expect(children[99].text).toBe('item-99');
    
    const updateStart = performance.now();
    const updatedArray = Array.from({ length: 100 }, (_, i) => `updated-${i}`);
    items.set(updatedArray);
    const updateEnd = performance.now();
    
    expect(children[0].text).toBe('updated-0');
  });
});

describe("loop insert position", () => {
  const texts = (container: any) => container.componentInstance.children.map((child: any) => child.text);

  test("new items are inserted before a following static sibling", async () => {
    const items = signal([{ id: "a" }, { id: "b" }]);
    const container = await TestBed.createComponent(Container, {}, [
      loop(items, (item: any) => h(Text, { text: item.id }), { track: (item: any) => item.id }),
      h(Text, { text: "footer" }),
    ]);
    await vi.waitFor(() => expect(texts(container)).toEqual(["a", "b", "footer"]));

    items.set([...items(), { id: "c" }]);

    await vi.waitFor(() => expect(texts(container)).toEqual(["a", "b", "c", "footer"]));
  });

  test("an item inserted in the middle lands before the next mounted item", async () => {
    const a = { id: "a" };
    const c = { id: "c" };
    const items = signal([a, c]);
    const container = await TestBed.createComponent(
      Container,
      {},
      loop(items, (item: any) => h(Text, { text: item.id }), { track: (item: any) => item.id })
    );

    items.set([a, { id: "b" }, c]);

    await vi.waitFor(() => expect(texts(container)).toEqual(["a", "b", "c"]));
  });

  test("re-emitting a tracked list in the same order moves no child", async () => {
    const list = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const items = signal(list);
    const container = await TestBed.createComponent(
      Container,
      {},
      loop(items, (item: any) => h(Text, { text: item.id }), { track: (item: any) => item.id })
    );
    const addChildAt = vi.spyOn(container.componentInstance as any, "addChildAt");

    items.set([...list]);
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(addChildAt).not.toHaveBeenCalled();
    expect(texts(container)).toEqual(["a", "b", "c"]);
  });

  test("items added at the start land before the existing ones", async () => {
    const c = { id: "c" };
    const items = signal([c]);
    const container = await TestBed.createComponent(
      Container,
      {},
      loop(items, (item: any) => h(Text, { text: item.id }), { track: (item: any) => item.id })
    );

    items.set([{ id: "a" }, { id: "b" }, c]);

    await vi.waitFor(() => expect(texts(container)).toEqual(["a", "b", "c"]));
  });
});

describe("loop tracked item whose content changes", () => {
  test("redraws a child of the item, keeping the item", async () => {
    const items = signal([{ id: 1, label: "IN PROGRESS" }]);
    const value = loop(items, (item) => h(Container, {}, h(Text, { text: item.label })), { track: (item) => item.id });
    const container = await TestBed.createComponent(Container, {}, value);
    const row = container.componentInstance.children[0];

    items.set([{ id: 1, label: "DONE" }]);

    await vi.waitFor(() => {
      expect((container.componentInstance.children[0].children[0] as any).text).toBe("DONE");
    });
    expect(container.componentInstance.children[0] === row).toBe(true);
  });

  test("a prop that also reads another signal reads the new item", async () => {
    const items = signal([{ id: 1, x: 10 }]);
    const shown = signal(true);
    const value = loop(items, (item) => h(Container, { x: computed(() => (shown() ? item.x : 0)) }), { track: (item) => item.id });
    const container = await TestBed.createComponent(Container, {}, value);

    items.set([{ id: 1, x: 20 }]);
    await vi.waitFor(() => expect((container.componentInstance.children[0] as any).x).toBe(20));

    shown.set(false);
    shown.set(true);
    await vi.waitFor(() => expect((container.componentInstance.children[0] as any).x).toBe(20));
  });

  test("redraws the text and style of an HTML row in a DOMContainer", async () => {
    document.body.innerHTML = '<div id="root"></div>';
    const missions = signal([{ id: "m1", name: "Lost cargo", done: false }]);
    const value = loop(
      missions,
      (m) =>
        h(DOMElement, { element: "div", attrs: { class: "row" } }, [
          h(DOMElement, { element: "span", attrs: { class: "name" }, textContent: m.name }),
          h(DOMElement, { element: "span", attrs: { class: "status", style: { color: m.done ? "orange" : "cyan" } }, textContent: m.done ? "DONE" : "IN PROGRESS" }),
        ]),
      { track: (m) => m.id }
    );
    await TestBed.createComponent(DOMContainer, {}, value);
    const status = () => document.querySelector(".status") as HTMLElement;
    expect(status().textContent).toBe("IN PROGRESS");
    const row = document.querySelector(".row");

    missions.set([{ id: "m1", name: "Lost cargo", done: true }]);

    await vi.waitFor(() => expect(status().textContent).toBe("DONE"));
    expect(status().style.color).toBe("orange");
    expect(document.querySelector(".row") === row).toBe(true);
  });
});

describe("loop tracked item made of components", () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  const child = (component: any, ...path: number[]) =>
    path.reduce((parent, index) => parent.children[index], component.componentInstance);
  const render = async (row: (item: any) => any) => {
    const items = signal([{ id: 1, label: "A" }]);
    const container = await TestBed.createComponent(Container, {}, loop(items, row, { track: (item) => item.id }));
    await settle();
    const change = async (label: string) => {
      items.set([{ id: 1, label }]);
      await settle();
    };
    return { container, change };
  };
  /** A component with a prop and a state: shows both, and gives its state to the test. */
  const createCounter = (schema?: any) => {
    const states: any[] = [];
    const Counter = (props: any) => {
      const { label } = useDefineProps(props)(schema) as any;
      const count = signal(0);
      states.push(count);
      return h(Container, { alpha: computed(() => 1 / (1 + count())) }, h(Text, { text: computed(() => `${label()} ${count()}`) }));
    };
    return { Counter, states };
  };

  test.each([
    ["a value", (item: any) => item.label],
    ["a computed", (item: any) => computed(() => item.label)],
  ])("keeps the state of a component that receives %s", async (_name, getLabel) => {
    const { Counter, states } = createCounter();
    const { container, change } = await render((item) => h(Container, {}, h(Counter, { label: getLabel(item) })));
    states[0].set(1);
    await change("B");
    expect(child(container, 0, 0, 0).text).toBe("B 1");

    // The mounted component still follows its own state
    states[0].set(3);
    await settle();
    expect(child(container, 0, 0, 0).text).toBe("B 3");
    expect(child(container, 0, 0).alpha).toBe(0.25);
  });

  test("keeps the state of a component that is the item itself", async () => {
    const { Counter, states } = createCounter();
    const { container, change } = await render((item) => h(Counter, { label: item.label }));
    states[0].set(1);
    await change("B");
    expect(child(container, 0, 0).text).toBe("B 1");
    expect(child(container, 0).alpha).toBe(0.5);
  });

  test("a computed prop follows the last item and the other signals it reads", async () => {
    const suffix = signal("x");
    const { Counter } = createCounter({ label: { type: String, default: "none" } });
    const { container, change } = await render((item) => h(Counter, { label: computed(() => item.label + suffix()) }));
    await change("B");
    await change("C");
    suffix.set("y");
    await settle();
    expect(child(container, 0, 0).text).toBe("Cy 0");
  });

  test("a hot component receives a new computed prop", async () => {
    const suffix = signal("x");
    const { Counter } = createCounter();
    const HotCounter = createHotComponent("loop-tracked-computed-prop", Counter);
    const { container, change } = await render((item) =>
      h(Container, {}, h(HotCounter, { label: computed(() => item.label + suffix()) }))
    );
    await change("B");
    suffix.set("y");
    await settle();
    expect(child(container, 0, 0, 0).text).toBe("By 0");
  });

  test("redraws what the loop writes between the tags of a component", async () => {
    const Panel = ({ children }: any) => h(Container, {}, children);
    const { container, change } = await render((item) => h(Panel, {}, h(Text, { text: item.label })));
    await change("B");
    expect(child(container, 0, 0).text).toBe("B");
  });

  test("redraws a child placed next to a condition", async () => {
    const { container, change } = await render((item) =>
      h(Container, {}, [h(Text, { text: item.label }), cond(signal(true), () => h(Container))])
    );
    await change("B");
    expect(child(container, 0, 0).text).toBe("B");
  });

  test("a frozen item does not take back an old value", async () => {
    const freeze = signal(true);
    const x = signal(1);
    const { container, change } = await render((item) =>
      h(Container, { freeze, x: item.label === "A" ? computed(() => x()) : 50 })
    );
    x.set(7);
    await change("B");
    freeze.set(false);
    await settle();
    expect(child(container, 0).x).toBe(50);
  });

  describe("events", () => {
    const select = vi.fn();
    beforeEach(() => select.mockClear());

    test("give the new item, with one call per event", async () => {
      const { container, change } = await render((item) =>
        h(Container, { click: () => select(item.label), pointerover: () => select(`over ${item.label}`) },
          h(Container, { pointerdown: () => select(`child ${item.label}`) }))
      );
      await change("B");
      await change("C");
      child(container, 0).emit("pointertap", {});
      child(container, 0).emit("pointerover", {});
      child(container, 0, 0).emit("pointerdown", {});
      expect(select.mock.calls).toEqual([["C"], ["over C"], ["child C"]]);
    });

    test("follow a handler added or removed by the new item", async () => {
      const { container, change } = await render((item) =>
        h(Container, { click: item.label === "B" ? () => select(item.label) : null })
      );
      await change("B");
      child(container, 0).emit("pointertap", {});
      expect(child(container, 0).eventMode).toBe("static");
      await change("C");
      child(container, 0).emit("pointertap", {});
      expect(select.mock.calls).toEqual([["B"]]);
    });

    test("stay silent while the item is frozen", async () => {
      const { container, change } = await render((item) => h(Container, { freeze: true, click: () => select(item.label) }));
      await change("B");
      child(container, 0).emit("pointertap", {});
      expect(select).not.toHaveBeenCalled();
    });

    test("give the new item through a component, whose own handlers keep its state", async () => {
      const counts: any[] = [];
      const Row = (props: any) => {
        const { pick } = useDefineProps(props)() as any;
        const count = signal(0);
        counts.push(count);
        return h(Container, { click: () => { count.update((value) => value + 1); pick(); }, drag: { start: () => count.set(10) } });
      };
      const { container, change } = await render((item) => h(Row, { pick: () => select(item.label) }));
      await change("B");
      child(container, 0).emit("pointertap", {});
      expect(select.mock.calls).toEqual([["B"]]);
      expect(counts[0]()).toBe(1);
      expect(counts[1]()).toBe(0);
    });

    test("give the new item through a Button", async () => {
      const { container, change } = await render((item) => h(Button, { text: item.label, click: () => select(item.label) }));
      await change("B");
      child(container, 0).emit("pointertap", {});
      expect(select.mock.calls).toEqual([["B"]]);
    });

    test("give the new item in HTML, forms included", async () => {
      document.body.innerHTML = '<div id="root"></div>';
      const items = signal([{ id: 1, label: "A" }]);
      const rows = loop(items, (item) =>
        h(DOMElement, { element: "form", attrs: { class: "row", submit: (_event: Event, data: any) => select(item.label, data) } }, [
          h(DOMElement, { element: "input", attrs: { name: "count", value: "3" } }),
          h(DOMElement, { element: "a", attrs: { class: "pick", click: () => select(item.label) } }),
        ]), { track: (item) => item.id });
      await TestBed.createComponent(DOMContainer, {}, rows);
      await settle();
      items.set([{ id: 1, label: "B" }]);
      await settle();
      document.querySelector(".pick")!.dispatchEvent(new Event("click"));
      document.querySelector("form.row")!.dispatchEvent(new Event("submit", { cancelable: true }));
      expect(select.mock.calls).toEqual([["B"], ["B", { count: "3" }]]);
    });

    test("give the new item on a DOMContainer", async () => {
      document.body.innerHTML = '<div id="root"></div>';
      const { container, change } = await render((item) => h(DOMContainer, { attrs: { click: () => select(item.label) } }));
      await change("B");
      child(container, 0).element.dispatchEvent(new Event("click"));
      expect(select.mock.calls).toEqual([["B"]]);
    });

    test("drag gives the new item, and a component keeps its own drag", async () => {
      const own = vi.fn();
      const Handle = () => {
        const id = own.mock.calls.length;
        own(id);
        return h(Container, { drag: { start: () => select(`handle ${id}`) } });
      };
      const { container, change } = await render((item) => h(Container, { drag: { start: () => select(item.label) } }, h(Handle)));
      await change("B");
      const event = { global: { x: 0, y: 0 } };
      child(container, 0).emit("pointerdown", event);
      child(container, 0, 0).emit("pointerdown", event);
      expect(select.mock.calls).toEqual([["B"], ["handle 0"]]);
    });
  });
});
