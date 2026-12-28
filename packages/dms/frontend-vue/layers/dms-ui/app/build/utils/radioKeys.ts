const RADIO = '[role="radio"]:not(:disabled)';

type Move = (index: number, count: number) => number;

const next: Move = (index, count) => (index + 1) % count;
const previous: Move = (index, count) => (index - 1 + count) % count;

const MOVES = new Map<string, Move>([
  ["ArrowRight", next],
  ["ArrowDown", next],
  ["ArrowLeft", previous],
  ["ArrowUp", previous],
  ["Home", () => 0],
  ["End", (_index, count) => count - 1],
]);

/**
 * The keyboard of a `role="radiogroup"`, bound to its `keydown`: an arrow,
 * Home or End focuses another radio of the group and picks it, as a native
 * group of radios does. The key stops there, so no shortcut of the page
 * takes it too.
 */
export function moveRadio(event: KeyboardEvent): void {
  const { currentTarget: group, target } = event;
  const move = MOVES.get(event.key);
  if (!move || !(group instanceof HTMLElement)) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const radios = [...group.querySelectorAll<HTMLElement>(RADIO)];
  const from = radios.findIndex((radio) => radio === target);
  if (from === -1) return;
  event.preventDefault();
  event.stopPropagation();
  const radio = radios[move(from, radios.length)];
  if (!radio || radio === target) return;
  radio.focus();
  radio.click();
}

/** The `tabindex` of the radio at `index`: Tab stops once in a group, on the checked radio, or on the first while none is (`checked` is -1). */
export function radioTabindex(index: number, checked: number): 0 | -1 {
  return index === Math.max(checked, 0) ? 0 : -1;
}
