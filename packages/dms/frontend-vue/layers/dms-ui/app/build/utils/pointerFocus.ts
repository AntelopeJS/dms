/**
 * Gives `element` the keyboard after a pointer press, with no focus ring:
 * the browser shows the ring for the keyboard alone, but not for focus moved
 * from code unless told so.
 */
export function focusByPointer(element: HTMLElement | null | undefined): void {
  const options: FocusOptions & { focusVisible?: boolean } = {
    preventScroll: true,
    focusVisible: false,
  };
  element?.focus(options);
}
