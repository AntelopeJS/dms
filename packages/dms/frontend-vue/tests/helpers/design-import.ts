import { flush } from "./mockup-runtime";

const find = (selector: string) =>
  document.querySelector<HTMLElement>(selector);

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

/** Pastes `text` in the import dialog and has it read. */
export async function readPasted(text: string): Promise<void> {
  const paste = find("textarea[data-dms-design-import-paste]");
  if (!(paste instanceof HTMLTextAreaElement)) throw new Error("no paste box");
  paste.value = text;
  paste.dispatchEvent(new Event("input"));
  await settle();
  find("[data-dms-design-import-read]")?.click();
  await settle();
}

/** Unfolds the rows the import placed nowhere. */
export async function openUnplaced(): Promise<void> {
  const summary = find(
    "[data-dms-design-import-unplaced] [data-dms-design-import-summary]",
  );
  if (!summary) throw new Error("no group");
  summary.click();
  await settle();
}

/** Picks `choice` for the `row` of the import. */
export async function choose(row: string, choice: string): Promise<void> {
  const select = find(
    `[data-dms-design-import-row="${row}"] select[data-dms-design-import-choice]`,
  );
  if (!(select instanceof HTMLSelectElement)) throw new Error(`no ${row}`);
  select.value = choice;
  select.dispatchEvent(new Event("change"));
  await settle();
}

/** How sure the import says it is of the place it gave `row`. */
export function confidenceOf(row: string): string | null | undefined {
  return find(
    `[data-dms-design-import-row="${row}"] [data-dms-design-import-confidence]`,
  )?.getAttribute("label");
}
