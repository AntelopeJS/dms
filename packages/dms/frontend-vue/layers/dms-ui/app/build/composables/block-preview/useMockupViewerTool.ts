import { watch, type Ref } from "vue";
import { useEventListener } from "@vueuse/core";
import {
  isControlKey,
  isFieldKey,
} from "../../../components/flow-canvas/canvasKeys";
import {
  useCanvasTool,
  type CanvasToolName,
} from "../../../components/flow-canvas/useCanvasTool";

/** The toolbar's tools a left click on the canvas uses: Select picks and edits, Hand drags the view. The Comment tool is the pins' own `isPlacing`. */
export type MockupViewerTool = CanvasToolName;

/** Marks what a canvas draws to look at, whose buttons are samples: Space over them holds the Hand in place of pressing them. */
export const SPACE_PANS_ATTRIBUTE = "data-dms-space-pans";

const isDrawnContent = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  target.closest(`[${SPACE_PANS_ATTRIBUTE}]`) !== null;

interface ViewerToolOptions {
  /** Whether the Comment tool is armed: arming it puts the tool back to Select, and choosing a tool disarms it. */
  isPlacing: Ref<boolean>;
  /** Whether holding Space turns the Hand on: never under the DB explorer, nor under Components' Focus view. */
  isActive: Readonly<Ref<boolean>>;
}

/**
 * The viewer's tool, one for the Overview, the page and the other tabs'
 * canvases, kept when the canvas switches between them: the shared canvas
 * tool, which the canvases' input handler reads to drag the view, with the
 * Comment tool beside it. Select, Hand and Comment are one exclusive set.
 * Holding Space outside a field, a button or a link turns the Hand on while
 * it is held, whatever the tool, and over the buttons of what a canvas draws
 * ({@link SPACE_PANS_ATTRIBUTE}): the viewer's window listener is the only
 * one that does, since the canvases' input handler runs without keys.
 */
export function useMockupViewerTool(options: ViewerToolOptions) {
  const canvasTool = useCanvasTool();
  const { tool, isSpaceHeld } = canvasTool;

  watch(options.isPlacing, (isArmed) => {
    if (isArmed) tool.value = "pointer";
  });

  watch(options.isActive, (isActive) => {
    if (!isActive) isSpaceHeld.value = false;
  });

  function onSpace(event: KeyboardEvent): void {
    if (event.code !== "Space") return;
    const isRelease = event.type === "keyup";
    if (isRelease) isSpaceHeld.value = false;
    if (!options.isActive.value) return;
    if (isFieldKey(event.target)) return;
    if (isControlKey(event.target) && !isDrawnContent(event.target)) return;
    event.preventDefault();
    isSpaceHeld.value = !isRelease;
  }

  useEventListener("keydown", onSpace);
  useEventListener("keyup", onSpace);
  useEventListener("blur", () => (isSpaceHeld.value = false));

  return {
    ...canvasTool,
    /** Chooses Select or Hand, which disarms the Comment tool. */
    choose(next: MockupViewerTool): void {
      canvasTool.choose(next);
      options.isPlacing.value = false;
    },
  };
}
