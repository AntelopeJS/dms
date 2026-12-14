import type { AtomName } from "./designComponents";

/** One variant of a public atom, as the Design system tab draws it. */
export interface RegistryVariant {
  atom: AtomName;
  variant: string;
}

export type RegistryFamilyId =
  | "buttons"
  | "badges"
  | "statuses"
  | "fields"
  | "tabs"
  | "segmented"
  | "cards"
  | "tables"
  | "kpis";

/** The states a sample is drawn in: hover and focus by the atom's own CSS, disabled and loading by its props. */
export type SampleState = "rest" | "hover" | "focus" | "disabled" | "loading";

export interface RegistryFamily {
  id: RegistryFamilyId;
  variants: RegistryVariant[];
  /** The states each variant is drawn in, side by side. */
  states: SampleState[];
}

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
    ],
    states: ["rest", "hover", "focus", "disabled", "loading"],
  },
  {
    id: "badges",
    variants: [
      { atom: "badge", variant: "primary-default" },
      { atom: "badge", variant: "success-solid" },
      { atom: "badge", variant: "neutral-outline" },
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
    ],
    states: ["rest"],
  },
  {
    id: "fields",
    variants: [
      { atom: "input", variant: "search" },
      { atom: "input", variant: "default" },
    ],
    states: ["rest", "hover", "focus", "disabled"],
  },
  {
    id: "tabs",
    variants: [{ atom: "tabs", variant: "table" }],
    states: ["rest"],
  },
  {
    id: "segmented",
    variants: [{ atom: "segmented", variant: "default" }],
    states: ["rest"],
  },
  {
    id: "cards",
    variants: [
      { atom: "card", variant: "default" },
      { atom: "card", variant: "elevated" },
    ],
    states: ["rest"],
  },
  {
    id: "tables",
    variants: [{ atom: "table", variant: "default" }],
    states: ["rest"],
  },
  {
    id: "kpis",
    variants: [{ atom: "kpi", variant: "default" }],
    states: ["rest"],
  },
];
