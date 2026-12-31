import { createComponent, destroyElement, Element, Props } from "./reactive";

const DOM_ROUTING_MAP: Record<string, string> = {
  Sprite: "DOMSprite",
};

/**
 * Creates the element which takes the place of another one in a `DOMContainer`.
 * What the component has set up (`mount`, effects) goes with it.
 */
export const createDomReplacement = (element: Element, tag: string, props: Props): Element => {
  element.propSubscriptions.forEach((sub) => sub.unsubscribe());
  const replacement = createComponent(tag, props);
  replacement.effectSubscriptions = element.effectSubscriptions;
  replacement.effectMounts = element.effectMounts;
  // A condition or a loop only knows the element it has created
  element.effectUnmounts.push(() => destroyElement(replacement));
  return replacement;
};

/** The element displayed in the page for a child of a `DOMContainer`: always the same one, as several places ask for it. */
export const toDomElement = (element: Element): Element => {
  const routedTag = DOM_ROUTING_MAP[element.tag];
  if (routedTag && !element.toDom) {
    const replacement = createDomReplacement(element, routedTag, element.propObservables ?? element.props);
    element.toDom = () => replacement;
  }
  return element.toDom?.() ?? element;
};
