import { onBeforeUnmount, shallowRef, type Ref } from "vue";
import { SKETCH_MAX_HEIGHT_PX } from "../../utils/blockPreview";

/**
 * The height a sketch frame takes for markup measured `content` CSS pixels
 * tall: rounded up and at most {@link SKETCH_MAX_HEIGHT_PX}, past which the
 * frame scrolls. Undefined for a document not laid out yet.
 */
export function sketchFitHeight(content: number): number | undefined {
  if (!Number.isFinite(content) || content <= 0) return undefined;
  return Math.min(SKETCH_MAX_HEIGHT_PX, Math.ceil(content));
}

/** The height measured on a sketch's twin frame, and the twin's `load` handler. */
export interface SketchFit {
  /** The fitted height, undefined until the twin has been laid out once. */
  height: Readonly<Ref<number | undefined>>;
  /** Measures the twin's new document and follows its size until the next load. */
  onTwinLoad: () => void;
}

/**
 * Measures a sketch on `twin`, a hidden copy of its frame that the viewer can
 * read: same markup, same width, no scripts, and a fixed height, so content
 * sized on the viewport (`vh`, `height:100%`) measures against a height that
 * never follows the measure. The drawn frame keeps its sandbox. A new
 * document (a state switch, a theme switch) keeps the last height until it
 * is measured.
 */
export function useSketchFit(
  twin: Readonly<Ref<HTMLIFrameElement | null>>,
): SketchFit {
  const height = shallowRef<number | undefined>();
  let observer: ResizeObserver | undefined;

  function measure(root: Element): void {
    const next = sketchFitHeight(root.getBoundingClientRect().height);
    if (next !== undefined) height.value = next;
  }

  function onTwinLoad(): void {
    observer?.disconnect();
    observer = undefined;
    const root = twin.value?.contentDocument?.documentElement;
    if (!root) return;
    measure(root);
    if (typeof ResizeObserver === "undefined") return;
    observer = new ResizeObserver(() => measure(root));
    observer.observe(root);
  }

  onBeforeUnmount(() => observer?.disconnect());
  return { height, onTwinLoad };
}
