import {
  onBeforeUnmount,
  onMounted,
  onScopeDispose,
  type Ref,
  ref,
  watch,
} from "vue";
import {
  COMMENT_KEYS,
  isFieldKey,
  matchCanvasKeys,
  matchesCombo,
} from "../../../components/flow-canvas/canvasKeys";
import { useCanvasTool } from "../../../components/flow-canvas/useCanvasTool";
import { commentPointAt, type PagePoint } from "./pagePoint";
import type { DiagramCamera } from "./useDiagramCamera";

/** What the canvases of the file draw on, where Space over a page holds the Hand in place of pressing it. */
const CANVAS = ".cf-diagram";

/** What takes Space for itself off a canvas: a button, a link, the fold of a flow's rules, and the list of them it scrolls. */
const OWNS_SPACE = "button, a[href], summary, [tabindex]";

/** What a click opens on a canvas: a page of the diagram, a state in its tray, a step of a flow. */
const OPENS_PAGE = ".cf-frame, .cf-state, .cf-step";

interface FileToolOptions {
  /** Whether a canvas shows, which the keys of the tools and Space act on. */
  isCanvasShown: () => boolean;
  /** Whether the version shown takes comments: an older one does not. */
  canComment: () => boolean;
}

/**
 * The tool of the file's canvases, one for All pages and Flows, as the
 * Studio's viewer keeps one: Select, where a click opens a page; Hand, where
 * a click opens nothing; and Comment, where a click on a page places a
 * comment at that point and puts the tool back to Select. The three are one
 * exclusive set. V, H and C choose them and Escape puts Comment away while a
 * canvas shows, and Space held outside a field or a button holds the Hand.
 */
export function useFileTool({ isCanvasShown, canComment }: FileToolOptions) {
  const tool = useCanvasTool();
  const isPlacing = ref(false);

  function choose(next: "pointer" | "hand"): void {
    tool.choose(next);
    isPlacing.value = false;
  }

  function togglePlacing(): void {
    const isArmed = !isPlacing.value && canComment();
    tool.choose("pointer");
    isPlacing.value = isArmed;
  }

  function onSpace(event: KeyboardEvent): void {
    const isRelease = event.type === "keyup";
    if (isRelease) tool.isSpaceHeld.value = false;
    if (!isCanvasShown() || isFieldKey(event.target)) return;
    const { target } = event;
    if (
      target instanceof Element &&
      !target.closest(CANVAS) &&
      target.closest(OWNS_SPACE)
    ) {
      return;
    }
    event.preventDefault();
    tool.isSpaceHeld.value = !isRelease;
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.code === "Space") {
      onSpace(event);
      return;
    }
    if (!isCanvasShown() || isFieldKey(event.target)) return;
    const keys = matchCanvasKeys(event);
    if (keys.includes("pointer_tool")) choose("pointer");
    else if (keys.includes("hand_tool")) choose("hand");
    else if (COMMENT_KEYS.some((combo) => matchesCombo(combo, event))) {
      togglePlacing();
    } else if (event.key === "Escape" && isPlacing.value) {
      isPlacing.value = false;
    } else return;
    event.preventDefault();
  }

  const release = () => {
    tool.isSpaceHeld.value = false;
  };
  addEventListener("keydown", onKeydown);
  addEventListener("keyup", onSpace);
  addEventListener("blur", release);
  onScopeDispose(() => {
    removeEventListener("keydown", onKeydown);
    removeEventListener("keyup", onSpace);
    removeEventListener("blur", release);
  });
  watch(canComment, (canNow) => {
    if (!canNow) isPlacing.value = false;
  });

  return { ...tool, isPlacing, choose, togglePlacing };
}

export type FileTool = ReturnType<typeof useFileTool>;

/**
 * The pointer listeners of a canvas: its camera's, then a click. The click a
 * drag ends with does nothing, and so does a click on a page with the Hand.
 * With Comment on, a click on a page places a comment at that point and
 * opens nothing, and a click on a page's title or the Enter key does
 * nothing; a pin that opens its comment and every other button still take
 * their own click, and the mark of a pin on a state's picture is part of the
 * picture. `heightOf` gives the height of a page drawn at the desktop width.
 */
export function canvasListeners(
  camera: Pick<DiagramCamera, "isDragging" | "listeners">,
  tool: Pick<FileTool, "isHand" | "isPlacing">,
  heightOf: Readonly<Ref<(page: string) => number>>,
  place: (point: PagePoint) => void,
) {
  return {
    ...camera.listeners,
    onClickCapture: (event: MouseEvent) => {
      if (camera.isDragging.value) {
        camera.isDragging.value = false;
        event.stopPropagation();
        return;
      }
      const { target } = event;
      if (!(target instanceof Element) || target.closest("button.cf-pin"))
        return;
      if (!target.closest(OPENS_PAGE)) return;
      if (!tool.isHand.value && !tool.isPlacing.value) return;
      event.stopPropagation();
      const isKeyed = event.detail === 0;
      if (tool.isHand.value || isKeyed) return;
      const point = commentPointAt(event, heightOf.value);
      if (!point) return;
      tool.isPlacing.value = false;
      place(point);
    },
  };
}

/** Shift+1 fits a canvas and Shift+0 zooms it to 100%, while `isShown` says it shows and no field has the key. */
export function useZoomKeys(
  camera: { fit: () => void; reset: () => void },
  isShown: () => boolean,
): void {
  function onKeydown(event: KeyboardEvent): void {
    if (!isShown() || isFieldKey(event.target)) return;
    const keys = matchCanvasKeys(event);
    if (keys.includes("fit_all")) camera.fit();
    else if (keys.includes("reset_zoom")) camera.reset();
    else return;
    event.preventDefault();
  }
  onMounted(() => addEventListener("keydown", onKeydown));
  onBeforeUnmount(() => removeEventListener("keydown", onKeydown));
}
