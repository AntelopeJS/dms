/** A mode of the mockup editor. The workbench draws the current mode's view under its top bar. */
export type MockupMode = "pages" | "flows" | "questions" | "design" | "build";

/** Every mode: the top bar's switch opens Pages, Flows, Questions and Design system, and Build it the build page. */
export const MOCKUP_MODES: readonly MockupMode[] = [
  "pages",
  "flows",
  "questions",
  "design",
  "build",
];

/**
 * The modes the workbench draws, in the order of {@link MOCKUP_MODES}: each mode opened once,
 * but only Pages until the workbench is mounted in the browser, so a URL that
 * names another mode never has the server render its canvas, which needs the
 * DOM; that mode is drawn on mount.
 */
export function drawnModes(
  opened: ReadonlySet<MockupMode>,
  isMounted: boolean,
): MockupMode[] {
  return MOCKUP_MODES.filter(
    (mode) => opened.has(mode) && (isMounted || mode === "pages"),
  );
}
