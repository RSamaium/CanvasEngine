import type { Point } from "./inspect";

/** In the order of the standard gamepad, with the names of an Xbox one. */
const BUTTONS = ["a", "b", "x", "y", "lb", "rb", "lt", "rt", "select", "start", "l3", "r3", "up", "down", "left", "right", "home"];

/** @returns Number of the button named `gamepad_a` or `button_0`, or `null` when it is the name of a key. */
export function resolveButton(name: string): number | null {
  const [, prefix, button] = /^(gamepad|button)_(\w+)$/i.exec(name) ?? [];
  if (!prefix) return null;
  const index = prefix.toLowerCase() === "gamepad" ? BUTTONS.indexOf(button.toLowerCase()) : Number(button);
  if (!(index >= 0 && index < BUTTONS.length)) {
    throw new Error(`Unknown button "${name}". Use ${BUTTONS.map((item) => `gamepad_${item}`).join(", ")}, or button_0 to button_${BUTTONS.length - 1}.`);
  }
  return index;
}

/** A gamepad which the page reads as a real one. It is plugged in when it is first used. */
export class VirtualGamepad {
  private pressed = new Set<number>();
  private axes = [0, 0, 0, 0];
  private index = -1;
  private isRead = false;

  setButton(button: number, isPressed: boolean) {
    this.connect();
    if (isPressed) this.pressed.add(button);
    else this.pressed.delete(button);
  }

  /** @param position - From -1 to 1 on each axis: to the right, and to the bottom. */
  setStick(side: "left" | "right", { x, y }: Point) {
    if (![x, y].every((value) => value >= -1 && value <= 1)) throw new Error("A stick goes from -1 to 1 on x and y.");
    this.connect();
    this.axes.splice(side === "left" ? 0 : 2, 2, x, y);
  }

  /** Why the game may not have seen what was done. */
  explain(): string | undefined {
    return this.isRead ? undefined : "Nothing in the game reads the gamepad.";
  }

  private connect() {
    if (this.index >= 0) return;
    const getReal = navigator.getGamepads?.bind(navigator);
    const list = () => Array.from(getReal?.() ?? [null, null, null, null]);
    const free = list().findIndex((gamepad) => !gamepad);
    this.index = free < 0 ? list().length : free;
    Object.defineProperty(navigator, "getGamepads", {
      configurable: true,
      value: () => {
        this.isRead = true;
        const gamepads: any[] = list();
        gamepads[this.index] = this.read();
        return gamepads;
      },
    });
    // GamepadEvent accepts only a gamepad made by the browser
    window.dispatchEvent(Object.assign(new Event("gamepadconnected"), { gamepad: this.read() }));
  }

  /** A copy, as the browser gives: it does not follow the gamepad. */
  private read() {
    return {
      id: "CanvasEngine Agent (STANDARD GAMEPAD)",
      index: this.index,
      connected: true,
      mapping: "standard",
      timestamp: performance.now(),
      axes: [...this.axes],
      buttons: BUTTONS.map((_, button) => {
        const pressed = this.pressed.has(button);
        return { pressed, touched: pressed, value: pressed ? 1 : 0 };
      }),
      vibrationActuator: null,
    };
  }
}
