import { nextTick } from "vue";
import { vi } from "vitest";

const SOURCE = "[data-dms-mockup-new-database-source]";

/** Picks the database source option whose trimmed text equals `label`. */
export function pickSource(root: HTMLElement, label: string): Promise<void> {
  const select = root.querySelector(SOURCE);
  if (!(select instanceof HTMLSelectElement)) throw new Error("no select");
  const index = [...select.options].findIndex(
    (option) => option.textContent?.trim() === label,
  );
  if (index < 0) throw new Error(`no option ${label}`);
  select.selectedIndex = index;
  select.dispatchEvent(new Event("change"));
  return nextTick();
}

/** Lets the flow's polls run: each wait of a second is a step of the fake clock. */
export async function settleDatabaseTimers(): Promise<void> {
  for (let step = 0; step < 6; step += 1) {
    await vi.advanceTimersByTimeAsync(1000);
  }
  await nextTick();
}
