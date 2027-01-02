/**
 * One key combination. `key` is `KeyboardEvent.key`, lower-cased. A combination
 * needs `command` (Ctrl, or ⌘ on macOS) and `alt` only when it says so, and
 * `shift` only when it says so either way. A `typed` one is a character the
 * layout produces, with whatever modifiers it takes (AltGr on an AZERTY
 * keyboard is Ctrl+Alt): only ⌘ rules it out. A combination with a `code`,
 * `KeyboardEvent.code`, is the key at that place on any layout, which `key`
 * only names: Shift+1 types `!` on a US keyboard and `1` on a French one.
 */
export interface KeyCombo {
  key: string;
  code?: string;
  command?: boolean;
  alt?: boolean;
  shift?: boolean;
  typed?: boolean;
}

/** The combinations that fire one action, the first one being the one shown. */
export type KeyCombos = readonly [KeyCombo, ...KeyCombo[]];

/**
 * The keys every canvas answers to, the one table the mockup's key handler,
 * the Vue Flow canvases' and the toolbar's tooltips read.
 */
export const CANVAS_KEYS = {
  pointer_tool: [{ key: "v" }],
  hand_tool: [{ key: "h" }],
  fit_all: [{ key: "1", code: "Digit1", shift: true }],
  reset_zoom: [{ key: "0", code: "Digit0", shift: true }],
  undo: [{ key: "z", command: true, shift: false }],
  redo: [
    { key: "z", command: true, shift: true },
    { key: "y", command: true },
  ],
} as const satisfies Record<string, KeyCombos>;

export type CanvasKeyId = keyof typeof CANVAS_KEYS;

/** The key that arms or disarms the Comment tool of the canvases that take comments: the Studio's viewer and the customer's file. */
export const COMMENT_KEYS = [{ key: "c" }] as const satisfies KeyCombos;

const KEY_NAMES: ReadonlyMap<string, string> = new Map([
  ["arrowup", "↑"],
  ["arrowdown", "↓"],
  ["escape", "Esc"],
  ["delete", "Delete"],
  ["backspace", "Backspace"],
  ["enter", "Enter"],
]);

/** Whether `event` presses `combo`. */
export function matchesCombo(combo: KeyCombo, event: KeyboardEvent): boolean {
  const isKey = combo.code
    ? event.code === combo.code
    : event.key.toLowerCase() === combo.key;
  if (!isKey) return false;
  if (event.metaKey && !combo.command) return false;
  if (combo.typed) return true;
  const isCommand = event.metaKey || event.ctrlKey;
  return (
    isCommand === (combo.command ?? false) &&
    event.altKey === (combo.alt ?? false) &&
    (combo.shift === undefined || event.shiftKey === combo.shift)
  );
}

function isCanvasKeyId(value: string): value is CanvasKeyId {
  return Object.hasOwn(CANVAS_KEYS, value);
}

const CANVAS_KEY_IDS: readonly CanvasKeyId[] =
  Object.keys(CANVAS_KEYS).filter(isCanvasKeyId);

/** The canvas keys `event` presses. */
export function matchCanvasKeys(event: KeyboardEvent): CanvasKeyId[] {
  return CANVAS_KEY_IDS.filter((id) =>
    CANVAS_KEYS[id].some((combo) => matchesCombo(combo, event)),
  );
}

/**
 * The keys of one combination as a keyboard prints them: `meta` is ⌘ on macOS
 * and Ctrl elsewhere, `alt` is ⌥ or Alt, which `keyLabel` resolves.
 */
export function comboKeys(combo: KeyCombo): string[] {
  return [
    ...(combo.command ? ["meta"] : []),
    ...(combo.alt ? ["alt"] : []),
    ...(combo.shift ? ["Shift"] : []),
    KEY_NAMES.get(combo.key) ?? combo.key,
  ];
}

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/**
 * Whether a key pressed on `target` belongs to it: a field, or a dialog over
 * the canvas. A dialog that holds the `canvas` given is not over it.
 */
export function isFieldKey(
  target: EventTarget | null,
  canvas?: Element | null,
): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || EDITABLE_TAGS.has(target.tagName)) {
    return true;
  }
  const dialog = target.closest("dialog, [role=dialog]");
  return dialog !== null && !(canvas && dialog.contains(canvas));
}

/** Whether a key pressed on `target` is a button's or a link's own, which Space presses. */
export function isControlKey(target: EventTarget | null): boolean {
  return (
    target instanceof Element && target.closest("button, a[href]") !== null
  );
}
