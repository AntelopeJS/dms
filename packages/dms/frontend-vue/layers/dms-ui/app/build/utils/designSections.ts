/** A section of the Design system's settings, in the order the board's regions open them. */
export type DesignSection =
  "logos" | "colours" | "typography" | "shape" | "style";

/**
 * The section each region of the board opens, by the `data-dms-design-group`
 * the region carries. The brand header and the board around its regions open
 * none: the settings open at their top.
 */
const SECTION_OF_REGION: ReadonlyMap<string, DesignSection> = new Map([
  ["logos", "logos"],
  ["colours", "colours"],
  ["shape", "shape"],
  ["typography", "typography"],
  ["style", "style"],
]);

/** What keeps a click of its own, on the board: its Health mark, its controls and links. */
const CONTROL = 'button, a, input, select, textarea, [role="button"]';

/** Whether a click at `target` on the board is on a control, which the click belongs to. */
export function isBoardControl(target: Element): boolean {
  return target.closest(CONTROL) !== null;
}

/** The section of the settings a click at `target` on the board opens: that of the innermost region it is in, none for the top. */
export function sectionAt(target: Element): DesignSection | undefined {
  const region = target.closest<HTMLElement>("[data-dms-design-group]");
  return SECTION_OF_REGION.get(region?.dataset.dmsDesignGroup ?? "");
}
