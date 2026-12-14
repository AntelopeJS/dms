import { flush } from "./mockup-runtime";

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

/** Opens the viewer's search with Ctrl K and returns its field, which the search's stand-in draws. */
export async function openSearch(host: ParentNode): Promise<HTMLInputElement> {
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }),
  );
  await settle();
  const field = host.querySelector("[data-dms-mockup-search-dialog] input");
  if (!(field instanceof HTMLInputElement)) throw new Error("no search");
  return field;
}

/** Types `text` in the open search `field`, and presses the first row it lists. */
export async function pickInSearch(
  host: ParentNode,
  field: HTMLInputElement,
  text: string,
): Promise<void> {
  field.value = text;
  field.dispatchEvent(new Event("input"));
  await settle();
  const row = host.querySelector<HTMLElement>("[data-dms-mockup-search-row]");
  if (!row) throw new Error(`no row for ${text}`);
  row.click();
  await settle();
}
