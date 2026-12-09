/**
 * The items of the top bar's `⋯` menu and of the title's menu, which the
 * dropdown stub draws as buttons labelled by their translation key.
 */
export const MENU_ITEM = {
  designEdits: "dms.mockup.design_edits_direct",
  mobile: "dms.mockup.width_mobile",
  desktop: "dms.mockup.width_desktop",
  history: "dms.mockup.history",
  shortcuts: "dms.mockup.shortcuts_title",
  exportPdf: "dms.mockup.export_pdf",
  ownAgent: "dms.mockup.agent_open",
} as const;

/** The Health item's label, which carries the count the `t` stub appends to its key. */
export function healthItem(count: number): string {
  return `dms.mockup.health.count ${count}`;
}

/** The item of the dropdown menu labelled `label`, or null when the menu has none. */
export function menuItem(
  host: ParentNode,
  label: string,
): HTMLElement | null {
  return host.querySelector<HTMLElement>(`[data-menu-item="${label}"]`);
}
