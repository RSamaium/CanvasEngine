import type { PageEvents, PointerKind } from "./events";
import type { Point } from "./inspect";
import { isDisabled, toPage } from "./page";

interface Finger {
  pointer: PointerKind;
  /** The element first touched receives all the events of the finger, wherever it goes. */
  target: Element;
  start: Point;
  point: Point;
  /** Still a tap: the finger has not moved, and no listener prevented what follows. */
  isTap: boolean;
  hasMouseEvents: boolean;
}

/** Further than this, a tap becomes a movement. */
const TAP_DISTANCE = 15;

/** The fingers on a touch screen, by number. */
export class Fingers {
  private fingers = new Map<number, Finger>();
  private hasCaptures = false;

  constructor(private getApp: () => any, private events: PageEvents) {}

  get isEmpty(): boolean {
    return this.fingers.size === 0;
  }

  /** The first number that is not on the screen, to tap while other fingers are held. */
  get free(): number {
    let id = 1;
    while (this.fingers.has(id)) id++;
    return id;
  }

  at(id: number): Point {
    return this.find(id).point;
  }

  down(id: number, point: Point) {
    if (this.fingers.has(id)) throw new Error(`Finger ${id} is already on the screen: lift it with touch_up, or use another finger.`);
    this.keepCaptures();
    const target = this.events.at(point);
    // A browser sends the click only for a finger that is alone on the screen
    const isPrimary = this.isEmpty;
    // 1 is the mouse
    const pointer: PointerKind = { pointerId: id + 1, pointerType: "touch", isPrimary };
    const finger: Finger = { pointer, target, start: point, point, isTap: isPrimary, hasMouseEvents: true };
    this.fingers.set(id, finger);
    this.events.cross(null, target, point, 1, pointer);
    finger.hasMouseEvents = this.events.send(target, "pointerdown", point, { buttons: 1 }, pointer);
    if (!this.touch("touchstart", finger)) finger.isTap = false;
  }

  move(id: number, point: Point) {
    const finger = this.find(id);
    finger.point = point;
    if (Math.hypot(point.x - finger.start.x, point.y - finger.start.y) > TAP_DISTANCE) finger.isTap = false;
    this.events.send(finger.target, "pointermove", point, { buttons: 1, button: -1 }, finger.pointer);
    this.touch("touchmove", finger);
  }

  up(id: number) {
    const finger = this.find(id);
    const { pointer, target, point } = finger;
    this.events.send(target, "pointerup", point, {}, pointer);
    this.fingers.delete(id);
    this.events.cross(target, null, point, 0, pointer);
    const isAllowed = this.touch("touchend", finger);
    if (!isAllowed || !finger.isTap || !target.isConnected || isDisabled(target)) return;
    // For the pages that know only the mouse
    if (finger.hasMouseEvents) {
      this.events.send(target, "mousemove", point);
      this.events.mouseDown(target, point, { buttons: 1 });
      this.events.send(target, "mouseup", point);
    }
    this.events.click(target, point, pointer);
  }

  private find(id: number): Finger {
    const finger = this.fingers.get(id);
    if (!finger) throw new Error(`Finger ${id} is not on the screen: put it with touch_down.`);
    return finger;
  }

  /** @returns `false` when a listener prevented the event. */
  private touch(type: string, changed: Finger): boolean {
    // Not in Safari and Firefox on a computer
    if (typeof TouchEvent === "undefined") return true;
    const toTouch = ({ pointer, target, point }: Finger) => {
      const { x: clientX, y: clientY } = toPage(this.getApp(), point);
      return new Touch({
        identifier: pointer.pointerId, target, clientX, clientY, pageX: clientX + scrollX, pageY: clientY + scrollY, radiusX: 1, radiusY: 1,
      });
    };
    const touches = [...this.fingers.values()].map(toTouch);
    return changed.target.dispatchEvent(new TouchEvent(type, {
      touches,
      targetTouches: touches.filter(({ target }) => target === changed.target),
      changedTouches: [toTouch(changed)],
      bubbles: true,
      cancelable: true,
      composed: true,
    }));
  }

  /** The browser does not know these fingers: a game that captures one would get an error. */
  private keepCaptures() {
    if (this.hasCaptures) return;
    this.hasCaptures = true;
    const { prototype } = Element;
    const { setPointerCapture, releasePointerCapture, hasPointerCapture } = prototype;
    const find = (pointerId: number) => [...this.fingers.values()].find(({ pointer }) => pointer.pointerId === pointerId);
    prototype.setPointerCapture = function (id) {
      const finger = find(id);
      if (finger) finger.target = this;
      else setPointerCapture.call(this, id);
    };
    prototype.releasePointerCapture = function (id) {
      if (!find(id)) releasePointerCapture.call(this, id);
    };
    prototype.hasPointerCapture = function (id) {
      const finger = find(id);
      return finger ? finger.target === this : hasPointerCapture.call(this, id);
    };
  }
}
