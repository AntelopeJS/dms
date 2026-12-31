/** The tabs of the editor's canvases that name what is selected in one pill. */
export type SelectionTab = "overview" | "flows" | "database" | "design";

/** What the pill of a tab reads: the middle action, and the label of the Isolate button once it is pressed. */
export interface SelectionTabText {
  action: { label: string; icon: string };
  showAll: string;
}

const INSPECT = {
  label: "dms.mockup.database_inspect",
  icon: "i-ph-sidebar-simple",
};

export const SELECTION_TABS: Record<SelectionTab, SelectionTabText> = {
  overview: {
    action: {
      label: "dms.mockup.overview_open_button",
      icon: "i-ph-arrow-square-out",
    },
    showAll: "dms.mockup.overview_show_all",
  },
  flows: {
    action: {
      label: "dms.mockup.overview_open_button",
      icon: "i-ph-arrow-square-out",
    },
    showAll: "dms.mockup.overview_show_all",
  },
  database: { action: INSPECT, showAll: "dms.mockup.database_show_all" },
  design: { action: INSPECT, showAll: "dms.mockup.components_show_all" },
};
