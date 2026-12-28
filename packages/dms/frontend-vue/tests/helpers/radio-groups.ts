/** Presses `key` on `target`, as the browser sends it to the focused element. */
export function pressKey(
  target: Element,
  key: string,
  init: KeyboardEventInit = {},
): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

/** The radios of `group` that the Tab key stops on. */
export const tabStops = (group: ParentNode): HTMLElement[] =>
  [...group.querySelectorAll<HTMLElement>("[role=radio]")].filter(
    (radio) => radio.tabIndex === 0,
  );
