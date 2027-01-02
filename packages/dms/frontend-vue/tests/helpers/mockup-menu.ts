/**
 * The items of the top bar's `⋯` menu and of the title's menu, which the
 * dropdown stub draws as buttons labelled by their translation key.
 */
export const MENU_ITEM = {
  mobile: "dms.mockup.width_mobile",
  desktop: "dms.mockup.width_desktop",
  history: "dms.mockup.history",
  shortcuts: "dms.mockup.shortcuts_title",
  customerExport: "dms.mockup.customer_export.menu",
  customerImport: "dms.mockup.customer_import.menu",
  stagingConnect: "dms.mockup.staging_connect.menu",
  ownAgent: "dms.mockup.agent_open",
} as const;

/** The Health item's label, which holds no count: the bubble beside it does. */
export const HEALTH_ITEM = "dms.mockup.health.menu";

/** The item of the dropdown menu labelled `label`, or null when the menu has none. */
export function menuItem(host: ParentNode, label: string): HTMLElement | null {
  return host.querySelector<HTMLElement>(`[data-menu-item="${label}"]`);
}
