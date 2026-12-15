/** The save bar a staged Matrix draws, while it has edits to save. */
export function saveBarOf(host: HTMLElement): HTMLElement | null {
  const bar = host.querySelector('[class*="--dms-save-bar-h"]');
  return bar instanceof HTMLElement && !bar.hasAttribute("inert") ? bar : null;
}

/** The button of `host` that carries `label` (the stand-in of Nuxt UI's button keeps it as an attribute). */
export function buttonLabelled(host: HTMLElement, label: string): HTMLElement {
  const found = [...host.querySelectorAll("button")].find(
    (button) => button.getAttribute("label") === label,
  );
  if (!found) throw new Error(`No button reads ${label}`);
  return found;
}
