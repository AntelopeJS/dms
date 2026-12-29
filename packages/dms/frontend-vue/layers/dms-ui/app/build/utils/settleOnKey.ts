/** Runs `settle` on a key press outside an IME composition, stopping the key's default action. */
export function settleOnKey(event: KeyboardEvent, settle: () => void): void {
  if (event.isComposing) return;
  event.preventDefault();
  settle();
}
