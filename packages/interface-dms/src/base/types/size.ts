/** Readable names for the size tokens of {@link SIZES}. */
export enum Size {
  tiny = "xs",
  small = "sm",
  medium = "md",
  large = "lg",
  huge = "xl",
}

/** The size tokens a component option accepts. */
export const SIZES = ["xs", "sm", "md", "lg", "xl"] as const;

/** A {@link Size}, which the editor completes, or any other text. */
export type SizeValue = Size | (string & {});

export type { ModalSize } from "../../component-options/action-target";
