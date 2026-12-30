import { Canvas } from "../components/Canvas";
import { Container } from "../components/Container";
import { DOMContainer } from "../components/DOMContainer";
import { DOMElement } from "../components/DOMElement";
import { DOMSprite } from "../components/DOMSprite";
import { Navigation } from "../components/FocusContainer";
import { Graphics } from "../components/Graphic";
import { Mesh } from "../components/Mesh";
import { NineSliceSprite } from "../components/NineSliceSprite";
import { ParticlesEmitter } from "../components/ParticleEmitter";
import { Sprite } from "../components/Sprite";
import { Text } from "../components/Text";
import { TilingSprite } from "../components/TilingSprite";
import { Viewport } from "../components/Viewport";

const ALL = {
  Canvas, Container, DOMContainer, DOMElement, DOMSprite, Navigation, Graphics, Mesh, NineSliceSprite,
  ParticlesEmitter, Sprite, Text, TilingSprite, Viewport,
};

/**
 * Makes all the components of CanvasEngine available to `createComponent`, which takes a name.
 *
 * A component registers itself when it is imported, so a template never needs this function. It puts all the components
 * in the game, with their libraries. The Vite plugin calls it for a file which creates a component from its name: you only
 * need it without the plugin.
 *
 * @returns The names of the components.
 *
 * @example
 * ```typescript
 * registerAllComponents();
 * const sprite = createComponent('Sprite', { image: 'hero.png' });
 * ```
 */
export function registerAllComponents(): string[] {
  // Naming the components is what keeps their files, and these files register them
  return Object.keys(ALL);
}
