import type { MockupBlockType } from "../../layers/dms-ui/app/entries/utils/mockupCatalog";

/** Standard KpiCard block-type catalog entry used by editor tests. */
export const KPI_BLOCK_TYPE: MockupBlockType = {
  type: "KpiCard",
  componentName: "dms-kpi-card",
  meta: { name: "KPI card", group: "visualization" },
  config: {
    title: { type: "string", ui: { label: "Title", group: "content" } },
  },
  defaults: {},
};

/** Molecule-level KpiCard block-type catalog entry used by search tests. */
export const KPI_MOLECULE_BLOCK_TYPE: MockupBlockType = {
  type: "KpiCard",
  componentName: "dms-kpi-card",
  meta: { name: "KPI card", level: "molecule" },
  config: {},
  defaults: {},
};
