export type StackAlignment = "start" | "center" | "end" | "stretch";

/** The gap between a stack's children when its spacing is unset or not a CSS length. */
export const STACK_SPACING = "8px";
export type StackDistribution =
  | "start"
  | "center"
  | "end"
  | "space-between"
  | "space-around"
  | "space-evenly";

export const alignmentMap: Record<StackAlignment, string> = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  stretch: "stretch",
};

export const distributionMap: Record<StackDistribution, string> = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  "space-between": "space-between",
  "space-around": "space-around",
  "space-evenly": "space-evenly",
};
