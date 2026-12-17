import type { AtomName } from "./atomKey";
import { INPUT_FAMILIES, type InputRow } from "./designInputRows";

export {
  INPUT_FAMILIES,
  INPUT_ROWS,
  type InputFamily,
  type InputFamilyId,
  type InputRow,
} from "./designInputRows";

/** One variant of a public atom, as the Design system tab draws it. */
export interface RegistryVariant {
  atom: AtomName;
  variant: string;
}

export type RegistryFamilyId =
  | "buttons"
  | "badges"
  | "statuses"
  | "inputs"
  | "tabs"
  | "segmented"
  | "cards"
  | "sidebar"
  | "nav"
  | "iconWell"
  | "surface"
  | "charts"
  | "tables"
  | "kpis";

/** The states a sample is drawn in: hover and focus by the atom's own CSS, disabled and loading by its props, invalid by its field's error, readonly by the display a read-only field shows. */
export type SampleState =
  "rest" | "hover" | "focus" | "disabled" | "loading" | "invalid" | "readonly";

/** A run of variants a card sets apart under a heading. */
export interface RegistryGroup {
  id: string;
  variants: RegistryVariant[];
}

export interface RegistryFamily {
  id: RegistryFamilyId;
  variants: RegistryVariant[];
  /** The states each variant is drawn in, side by side. */
  states: SampleState[];
  /** The variants by heading, in the order the card draws them: `variants` flattened. */
  groups?: RegistryGroup[];
  /** The `atom:variant` keys of a sample too wide for a cell: drawn once across every state column in a card of states (the button sizes), on a row of its own in a card of figures (a table). */
  spanning?: string[];
}

const inputVariant = (row: InputRow): RegistryVariant => ({
  atom: "input",
  variant: row.variant,
});

/**
 * The atoms of the Components canvas, the closed list of D14 and the public
 * atoms the blocks render, each with the variants the DMS blocks render and
 * the ones a project commonly picks. Variant ids are the ones the preview
 * reports and the mockup counts: `<colour>-<variant>` for buttons and badges,
 * the tone for statuses, `table` for a table's tabs.
 */
export const REGISTRY_FAMILIES: readonly RegistryFamily[] = [
  {
    id: "buttons",
    variants: [
      { atom: "button", variant: "primary-default" },
      { atom: "button", variant: "primary-soft" },
      { atom: "button", variant: "neutral-outline" },
      { atom: "button", variant: "neutral-ghost" },
      { atom: "button", variant: "primary-subtle" },
      { atom: "button", variant: "neutral-link" },
      { atom: "button", variant: "primary-default-icon" },
      { atom: "button", variant: "primary-default-sizes" },
    ],
    states: ["rest", "hover", "focus", "disabled", "loading"],
    spanning: ["button:primary-default-sizes"],
  },
  {
    id: "badges",
    variants: [
      { atom: "badge", variant: "primary-default" },
      { atom: "badge", variant: "success-solid" },
      { atom: "badge", variant: "neutral-outline" },
      { atom: "badge", variant: "primary-soft" },
      { atom: "badge", variant: "neutral-subtle" },
      { atom: "badge", variant: "primary-default-icon" },
    ],
    states: ["rest"],
  },
  {
    id: "statuses",
    variants: [
      { atom: "status", variant: "success" },
      { atom: "status", variant: "warning" },
      { atom: "status", variant: "error" },
      { atom: "status", variant: "primary" },
      { atom: "status", variant: "secondary" },
      { atom: "status", variant: "neutral" },
      { atom: "status", variant: "info" },
      { atom: "status", variant: "success-live" },
      { atom: "status", variant: "warning-outline" },
      { atom: "status", variant: "neutral-text" },
    ],
    states: ["rest"],
  },
  {
    id: "inputs",
    variants: INPUT_FAMILIES.flatMap((family) => family.rows.map(inputVariant)),
    states: ["rest"],
    groups: INPUT_FAMILIES.map((family) => ({
      id: family.id,
      variants: family.rows.map(inputVariant),
    })),
  },
  {
    id: "tabs",
    variants: [
      { atom: "tabs", variant: "table" },
      { atom: "tabs", variant: "icons" },
    ],
    states: ["rest"],
    spanning: ["tabs:table", "tabs:icons"],
  },
  {
    id: "segmented",
    variants: [
      { atom: "segmented", variant: "default" },
      { atom: "segmented", variant: "mono" },
      { atom: "segmented", variant: "icons" },
    ],
    states: ["rest"],
    spanning: ["segmented:default", "segmented:mono", "segmented:icons"],
  },
  {
    id: "cards",
    variants: [
      { atom: "card", variant: "default" },
      { atom: "card", variant: "elevated" },
      { atom: "card", variant: "selected" },
    ],
    states: ["rest"],
    spanning: ["card:default", "card:elevated", "card:selected"],
  },
  {
    id: "sidebar",
    variants: [{ atom: "sidebar", variant: "default" }],
    states: ["rest"],
    spanning: ["sidebar:default"],
  },
  {
    id: "nav",
    variants: [
      { atom: "nav", variant: "list" },
      { atom: "nav", variant: "bar" },
    ],
    states: ["rest"],
    spanning: ["nav:list", "nav:bar"],
  },
  {
    id: "iconWell",
    variants: [{ atom: "iconWell", variant: "default" }],
    states: ["rest"],
    spanning: ["iconWell:default"],
  },
  {
    id: "surface",
    variants: [{ atom: "surface", variant: "default" }],
    states: ["rest"],
    spanning: ["surface:default"],
  },
  {
    id: "charts",
    variants: [{ atom: "chart", variant: "default" }],
    states: ["rest"],
    spanning: ["chart:default"],
  },
  {
    id: "tables",
    variants: [
      { atom: "table", variant: "default" },
      { atom: "table", variant: "empty" },
      { atom: "table", variant: "loading" },
    ],
    states: ["rest"],
    spanning: ["table:default", "table:empty", "table:loading"],
  },
  {
    id: "kpis",
    variants: [{ atom: "kpi", variant: "default" }],
    states: ["rest"],
  },
];
