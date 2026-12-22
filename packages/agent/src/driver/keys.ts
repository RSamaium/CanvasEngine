interface Key {
  key: string;
  code: string;
  keyCode: number;
}

const KEYS: Record<string, Key> = {
  up: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
  down: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
  left: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
  right: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
  space: { key: " ", code: "Space", keyCode: 32 },
  enter: { key: "Enter", code: "Enter", keyCode: 13 },
  escape: { key: "Escape", code: "Escape", keyCode: 27 },
  tab: { key: "Tab", code: "Tab", keyCode: 9 },
  backspace: { key: "Backspace", code: "Backspace", keyCode: 8 },
  delete: { key: "Delete", code: "Delete", keyCode: 46 },
  shift: { key: "Shift", code: "ShiftLeft", keyCode: 16 },
  ctrl: { key: "Control", code: "ControlLeft", keyCode: 17 },
  alt: { key: "Alt", code: "AltLeft", keyCode: 18 },
  home: { key: "Home", code: "Home", keyCode: 36 },
  end: { key: "End", code: "End", keyCode: 35 },
  pageup: { key: "PageUp", code: "PageUp", keyCode: 33 },
  pagedown: { key: "PageDown", code: "PageDown", keyCode: 34 },
};
for (let index = 0; index < 26; index++) {
  const letter = String.fromCharCode(97 + index);
  KEYS[letter] = { key: letter, code: `Key${letter.toUpperCase()}`, keyCode: 65 + index };
}
for (let digit = 0; digit < 10; digit++) {
  KEYS[digit] = KEYS[`n${digit}`] = { key: String(digit), code: `Digit${digit}`, keyCode: 48 + digit };
}
for (let index = 1; index <= 12; index++) {
  KEYS[`f${index}`] = { key: `F${index}`, code: `F${index}`, keyCode: 111 + index };
}

const ALIASES: Record<string, string> = { " ": "space", esc: "escape", control: "ctrl", return: "enter" };

/** Accepts the names of the `controls` directive (`up`, `space`, `a`) and those of the browser (`ArrowUp`). */
export function resolveKey(name: string): Key {
  const lower = name.toLowerCase();
  const normalized = lower === " " ? lower : lower.replace(/^(arrow|key|digit)(?=.)/, "").replace(/[\s_-]/g, "");
  const key = KEYS[ALIASES[normalized] ?? normalized];
  if (!key) throw new Error(`Unknown key "${name}". Use names such as up, left, space, enter, a, 1 or f1.`);
  return key;
}
