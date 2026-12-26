/**
 * How a generated form shows a field the data API makes read-only
 */
export enum ReadonlyBehaviorType {
  /** Shown and locked, even when the data API lets the form write the field. */
  disabled = "disabled",
  /** Left out of the form. A field the form can write stays in it. */
  hidden = "hidden",
  /** Shown and locked. A field the form can write is edited as usual. */
  default = "default",
}

/**
 * Readonly behavior configuration, one per form. A form left out behaves as
 * `default`.
 */
export interface ReadonlyBehaviorConfig {
  new?: ReadonlyBehaviorType;
  edit?: ReadonlyBehaviorType;
  view?: ReadonlyBehaviorType;
}

/**
 * Readonly behavior type (enum or config object). A single value applies to
 * every form.
 */
export type ReadonlyBehavior = ReadonlyBehaviorType | ReadonlyBehaviorConfig;
