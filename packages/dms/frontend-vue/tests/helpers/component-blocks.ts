import { vi } from "vitest";
import { ref, shallowRef } from "vue";
import { isString } from "../../layers/dms-core/app/utils/type-check";
import { useComponentsCanvas } from "../../layers/dms-ui/app/entries/composables/block-preview/useComponentsCanvas";
import { buildCanvasCards } from "../../layers/dms-ui/app/entries/utils/designComposition";
import type { MockupMode } from "../../layers/dms-ui/app/entries/utils/mockupModes";
import type { MockupBlockType } from "../../layers/dms-ui/app/entries/utils/mockupCatalog";
import type { MockupModuleComponent } from "../../layers/dms-ui/app/entries/utils/mockup";

const block = (
  type: string,
  name: string,
  level: "atom" | "molecule" | "organism",
  madeOf: string[],
): MockupBlockType => ({
  type,
  componentName: `dms-${type.toLowerCase()}`,
  meta: { name, icon: "i-ph-cube", group: "data", level, madeOf },
  config: {},
  defaults: {},
});

/** Block types as the catalog lists them, each tagged as its registration is. */
export const COMPONENT_BLOCKS: MockupBlockType[] = [
  block("Spacer", "Spacer", "atom", []),
  block("PeriodSelector", "Period selector", "molecule", [
    "segmented",
    "button",
  ]),
  block("KpiCard", "KPI card", "molecule", ["card"]),
  block("ChartLine", "Line chart", "molecule", ["card"]),
  block("TableView", "Table", "organism", [
    "card",
    "input",
    "button",
    "tabs",
    "table",
    "status",
    "badge",
  ]),
  block("Form", "Form", "organism", ["card", "input", "button"]),
  block("ResourceForm", "Table form", "organism", ["Form"]),
  block("ChartCard", "Chart card", "organism", ["card", "ChartLine"]),
  block("PageToolbar", "Page toolbar", "organism", [
    "button",
    "PeriodSelector",
  ]),
];

/** Custom components two installed modules ship: one tagged, one not. */
export const MODULE_COMPONENTS: MockupModuleComponent[] = [
  {
    componentName: "SeatQuotaBanner",
    module: "saas",
    moduleTitle: "SaaS",
    name: "Seat quota",
    description: "Warns when the seats run out",
    icon: "i-ph-users",
    level: "molecule",
    madeOf: ["card", "button", "KpiCard"],
  },
  {
    componentName: "MailTemplateEditor",
    module: "mailing",
    moduleTitle: "Mailing",
    name: "Template editor",
    level: "organism",
  },
];

/**
 * Block types whose cards make the chains the canvas tests walk: molecules
 * between the atoms and the organisms, each made of what its code draws.
 */
export const CANVAS_BLOCKS: MockupBlockType[] = [
  block("SearchToolbar", "Search toolbar", "molecule", ["input", "button"]),
  block("PeriodSelector", "Period selector", "molecule", [
    "segmented",
    "button",
  ]),
  block("FormField", "Form field", "molecule", ["input"]),
  block("KpiCard", "KPI card", "molecule", ["card"]),
  block("RecordCard", "Record card", "molecule", ["status", "button"]),
  block("TableView", "Table view", "organism", [
    "SearchToolbar",
    "tabs",
    "table",
    "status",
    "button",
  ]),
  block("Form", "Form", "organism", ["card", "FormField", "button"]),
  block("KpiRow", "KPI row", "organism", ["PeriodSelector", "KpiCard"]),
  block("ChartCard", "Chart card", "organism", ["card"]),
  block("Dashboard", "Dashboard", "organism", ["KpiRow"]),
];

export function makeCanvas(
  modeOrExtra:
    MockupMode | Partial<Parameters<typeof useComponentsCanvas>[0]> = "design",
) {
  vi.stubGlobal("useDmsState", <T>(_key: string, init: () => T) => ref(init()));
  const extra = isString(modeOrExtra)
    ? { mode: ref<MockupMode>(modeOrExtra) }
    : modeOrExtra;
  return useComponentsCanvas({
    name: "shop",
    mode: ref<MockupMode>("design"),
    cards: shallowRef(buildCanvasCards(CANVAS_BLOCKS, [])),
    ...extra,
  });
}
