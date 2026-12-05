/**
 * The items of the top bar's `⋯` menu and of the title's menu, which the
 * dropdown stub draws as buttons labelled by their translation key.
 */
export const MENU_ITEM = {
  realData: "dms.mockup.real_data",
  designEdits: "dms.mockup.design_edits_direct",
  mobile: "dms.mockup.width_mobile",
  desktop: "dms.mockup.width_desktop",
  editPanel: "dms.mockup.edit_panel",
  inspector: "dms.mockup.inspector",
  history: "dms.mockup.history",
  shortcuts: "dms.mockup.shortcuts_title",
} as const;

/** The item of the dropdown menu labelled `label`, or null when the menu has none. */
export function menuItem(
  host: ParentNode,
  label: (typeof MENU_ITEM)[keyof typeof MENU_ITEM],
): HTMLElement | null {
  return host.querySelector<HTMLElement>(`[data-menu-item="${label}"]`);
}
