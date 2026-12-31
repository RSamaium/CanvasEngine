/**
 * Whether a pointer event comes from the main button: the left one of a mouse, a finger, the tip of a pen.
 *
 * A click made with the keyboard has no button, and counts as the main one.
 */
export const isMainButton = (event?: { button?: number }): boolean => !event?.button;
