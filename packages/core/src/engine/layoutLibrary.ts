import * as library from "@pixi/layout";

/**
 * `@pixi/layout`, imported from this file only.
 *
 * The library defines `Container.prototype.layout` when it is evaluated, but its setter fails until Yoga is ready. So this
 * module puts back the accessor which was there before anything else can run, and `layoutLoader` takes the one of the library
 * when everything is ready.
 */
import { Container } from "pixi.js";
import { placeholder } from "./layoutPlaceholder";

const real = Object.getOwnPropertyDescriptor(Container.prototype, "layout")!;
Object.defineProperty(Container.prototype, "layout", placeholder);

export { library, real };
