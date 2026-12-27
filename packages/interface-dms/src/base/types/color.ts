/**
 * The colour names of the interface, for a thing that is clicked: a button, a
 * row action, a tab. A thing that shows a state takes a `Tone`.
 */
export enum Color {
  primary = "primary",
  secondary = "secondary",
  success = "success",
  info = "info",
  warning = "warning",
  error = "error",
  neutral = "neutral",
}

/** A {@link Color}, which the editor completes, or any other text. */
export type ColorValue = Color | (string & {});
