import type { JsonValue } from "./json";

/**
 * The levels of the design system, from the smallest part up. The mockup's
 * Components tab files every block type and reusable custom component in the
 * lane of its level.
 */
export const COMPONENT_LEVELS = ["atom", "molecule", "organism"] as const;

/**
 * How far a block or a component is composed: an `atom` is built from no
 * other part (a layout primitive is one), a `molecule` puts a few atoms
 * together, an `organism` is a section of a page built from molecules and
 * atoms. No part sits at a higher level than what it is part of.
 */
export type ComponentLevel = (typeof COMPONENT_LEVELS)[number];

/**
 * The atoms of the design system a block or a component can be made of: the
 * controls the DMS theme styles, which no block type stands for.
 */
export const DESIGN_ATOMS = [
  "button",
  "input",
  "badge",
  "status",
  "tabs",
  "segmented",
  "card",
  "table",
] as const;

/** One atom of {@link DESIGN_ATOMS}. */
export type DesignAtom = (typeof DESIGN_ATOMS)[number];

/**
 * Where a block or a component sits in the design system, and what it is
 * built from. A block type declares it in `RegisterBlockType`'s `meta`, a
 * custom component in `.meta()`:
 *
 * ```typescript
 * CustomComponent("SeatQuotaBanner").meta({
 *   name: "Seat quota",
 *   level: "molecule",
 *   madeOf: ["Banner", "button"],
 *   sample: { options: { seats: 8, limit: 10 } },
 * });
 * ```
 *
 * The Components tab draws an arrow from each part to the component made of
 * it.
 *
 * A custom component is reusable when its `.meta()` declares a `level` or a
 * `sample`, and the tab lists it only when it declares both. One that declares
 * neither is not listed. One that declares only one of them is left out, and a
 * warning names the field it lacks. Every DMS block type declares a `level`
 * and a `sample`.
 */
export interface ComponentAnatomy {
  /** Its level in the design system, the lane the Components tab lists it in. */
  level?: ComponentLevel;
  /**
   * What it is built from: a design atom by its {@link DesignAtom} name
   * (`button`), a block type by its catalog key (`Card`), or a custom
   * component by its component name. Empty for one built from nothing else.
   */
  madeOf?: readonly string[];
}

/**
 * What the Components tab draws a custom component with: the options it is
 * given over the ones its `.options()` sets. The card mounts the component the
 * dashboard registers under its name, so its options reach no route of the
 * project, and keeps its icon and description while the dashboard registers
 * none.
 */
export interface ComponentSample {
  options?: { [key: string]: JsonValue };
}

/**
 * What a component shows of itself: its name, description and icon in the
 * roles editor and the mockup, and its {@link ComponentAnatomy} in the
 * mockup's Components tab.
 */
export interface ComponentMetadata extends ComponentAnatomy {
  name: string;
  description?: string;
  icon?: string;
  /** What the Components tab draws a reusable custom component with, next to its `level`. */
  sample?: ComponentSample;
}
