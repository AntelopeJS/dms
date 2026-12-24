/**
 * Where an injected component sits relative to its anchor. `end` appends it
 * after every component of the target page.
 */
export type PlacementSide = "before" | "after" | "end";

/**
 * An anchor names a position on the *target* page by the static field names
 * leading to it, never by a reference to the component itself: an extending
 * module has no access to the target module's classes. `"table"` is the page's
 * static `table` field, `"content.tasks"` (or `["content", "tasks"]`) the
 * child declared as `tasks` under its `content` field.
 */
export type ComponentAnchor = string | readonly string[];

/**
 * Placement of a component injected into another page by
 * `@RegisterPageExtension`. Ignored on a component declared on its own page.
 */
export interface ComponentPlacement {
  side: PlacementSide;
  /** The anchor split at its dots; absent when `side` is `end`. */
  anchor?: readonly string[];
  /** Rank among the components placed at one spot, lowest first. */
  order: number;
}

/** Placement of a component that declared none: appended, no ordering hint. */
export const DEFAULT_PLACEMENT: ComponentPlacement = {
  side: "end",
  order: 0,
};
