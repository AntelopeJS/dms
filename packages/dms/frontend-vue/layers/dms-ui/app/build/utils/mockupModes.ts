/** A mode of the mockup editor. The workbench draws the current mode's view under its top bar. */
export type MockupMode = "pages" | "components" | "design";

/** The modes in the order the top bar's switch lists them. */
export const MOCKUP_MODES: readonly MockupMode[] = [
  "pages",
  "components",
  "design",
];
