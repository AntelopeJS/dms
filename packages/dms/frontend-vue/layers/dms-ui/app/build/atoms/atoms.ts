import { BADGE_UI, CARD_UI, TABLE_UI } from "./nuxtUiConfig";

/** A value an app config holds: plain data. */
export type ConfigValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly ConfigValue[]
  | ConfigRecord;

/** A record of an app config, such as the config under one `ui` key. */
export interface ConfigRecord {
  readonly [key: string]: ConfigValue;
}

/**
 * One atom of the dashboard: a piece of UI drawn by one or more components,
 * which an app restyles everywhere through one `ui` app config key, the
 * atom's key in {@link DMS_ATOMS}. The config under the key is a
 * tailwind-variants config: its slot classes are tailwind-merged over the
 * atom's own, and its variants and compound variants match what the atom
 * passes.
 */
export interface DmsAtom {
  /** The components that draw it, by their registered name. */
  readonly components: readonly string[];
  /** The slot styling the atom's outermost element. */
  readonly root: string;
  /**
   * The DMS's own config under the key, for the Nuxt UI component of that
   * name: the atom's renderings keep their look and take only what the
   * app's layers set on top of it.
   */
  readonly nuxtUi?: ConfigRecord;
}

/**
 * Every atom an app can restyle through its own `ui` key, by key. Buttons
 * take Nuxt UI's `ui.button`.
 */
export const DMS_ATOMS = {
  badge: {
    components: ["UBadge", "DmsStatusPill", "DmsInstantSaveBadge"],
    root: "base",
    nuxtUi: BADGE_UI,
  },
  card: {
    components: [
      "UCard",
      "DmsCardPanel",
      "DmsSectionPanel",
      "DmsStatCell",
      "DmsStatGroup",
      "DmsNavCard",
      "DmsRecordCard",
      "DmsMasterDetail",
      "DmsTableRoot",
    ],
    root: "root",
    nuxtUi: CARD_UI,
  },
  chipGroup: { components: ["DmsChipGroup"], root: "root" },
  copyButton: { components: ["DmsCopyButton"], root: "base" },
  dropZone: { components: ["DmsDropZone"], root: "root" },
  fieldRow: { components: ["DmsFieldRow"], root: "root" },
  formSectionNav: { components: ["DmsFormSectionNav"], root: "root" },
  gridTable: { components: ["DmsGridTable"], root: "root" },
  layoutFooter: { components: ["DmsLayoutFooter"], root: "root" },
  listRow: { components: ["DmsListRow"], root: "root" },
  liveToggle: { components: ["DmsLiveToggleBlock"], root: "root" },
  masterDetail: { components: ["DmsMasterDetail"], root: "root" },
  radioRow: { components: ["DmsRadioRow"], root: "root" },
  rowButton: { components: ["DmsRowButton"], root: "root" },
  segmentedControl: { components: ["DmsSegmentedControl"], root: "root" },
  table: { components: ["DmsTableRoot"], root: "root", nuxtUi: TABLE_UI },
  tableActions: { components: ["DmsTableActions"], root: "root" },
  tableFiltersRow: { components: ["DmsFiltersRow"], root: "root" },
  tableMenu: { components: ["DmsTableMenu"], root: "root" },
  tableMenuColumn: { components: ["DmsMenuColumns"], root: "root" },
  tableMenuDensity: { components: ["DmsMenuDensity"], root: "list" },
  tableMenuFilter: { components: ["DmsMenuFilter"], root: "root" },
  tableMenuImport: { components: ["DmsMenuImport"], root: "root" },
  tableMenuPage: { components: ["DmsMenuPage"], root: "root" },
  tableMenuRoot: { components: ["DmsMenuRoot"], root: "list" },
  tableMenuSort: { components: ["DmsMenuSort"], root: "root" },
  tableMenuViewMode: { components: ["DmsMenuViewMode"], root: "root" },
  tablePagination: { components: ["DmsTablePagination"], root: "root" },
  tableRowSelection: { components: ["DmsRowSelection"], root: "base" },
  tableTabs: { components: ["DmsTableTabs"], root: "root" },
  tableViews: { components: ["DmsTableViews"], root: "strip" },
} as const satisfies Record<string, DmsAtom>;

/** The `ui` app config key of an atom. */
export type DmsAtomKey = keyof typeof DMS_ATOMS;
