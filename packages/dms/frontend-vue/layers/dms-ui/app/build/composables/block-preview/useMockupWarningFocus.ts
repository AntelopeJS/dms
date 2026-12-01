import { type Ref, ref, type ShallowRef, watch } from "vue";
import type { PreviewRect } from "../../utils/blockPreviewMessages";
import type { MockupWarning } from "../../utils/mockup";
import type { MockupSpecDocument } from "../../utils/mockupSpec";
import { warnedNode } from "../../utils/mockupSpec";

/** The space kept above a block scrolled to, so its selection outline shows whole. */
const SCROLL_MARGIN = 24;

interface WarningFocusOptions {
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  /** The id of the page on screen. */
  pageId: Readonly<Ref<string | undefined>>;
  openPage: (id: string) => void;
  selection: Ref<string | undefined>;
  /** Where the selected block is drawn in the frame, once the frame reported it. */
  selected: Readonly<Ref<{ rect: PreviewRect } | undefined>>;
  /** The canvas the frame is drawn in, which scrolls. */
  canvas: Readonly<ShallowRef<HTMLElement | null>>;
  /** The element the frame is drawn in, scaled by `scale` from its top left corner. */
  stage: Readonly<ShallowRef<HTMLElement | null>>;
  scale: Readonly<Ref<number>>;
}

interface Target {
  page: string;
  node?: string;
}

/**
 * Leads a warning to what it is about: opens its page, selects the block it
 * is in, and scrolls the canvas to the block once the frame drew it. A
 * warning on the page alone, such as a missing description, opens the page
 * at its top with nothing selected.
 */
export function useMockupWarningFocus(options: WarningFocusOptions) {
  const pending = ref<Target>();
  const scrolling = ref<string>();

  function scrollTo(top: number, left = 0): void {
    options.canvas.value?.scrollTo({
      top: Math.max(0, top),
      left: Math.max(0, left),
      behavior: "smooth",
    });
  }

  function land(): void {
    const target = pending.value;
    if (!target || options.pageId.value !== target.page) return;
    pending.value = undefined;
    options.selection.value = target.node;
    scrolling.value = target.node;
    if (target.node === undefined) scrollTo(0);
  }

  watch([pending, options.pageId], land, { flush: "post" });

  watch(
    [scrolling, options.selected],
    ([node, block]) => {
      const canvas = options.canvas.value;
      const stage = options.stage.value;
      if (!node || !block || !canvas || !stage) return;
      if (options.selection.value !== node) return;
      scrolling.value = undefined;
      const view = canvas.getBoundingClientRect();
      const frame = stage.getBoundingClientRect();
      const scale = options.scale.value;
      scrollTo(
        frame.top -
          view.top +
          canvas.scrollTop +
          block.rect.y * scale -
          SCROLL_MARGIN,
        frame.left -
          view.left +
          canvas.scrollLeft +
          block.rect.x * scale -
          SCROLL_MARGIN,
      );
    },
    { flush: "post" },
  );

  return {
    /** Goes to the block, or the page, `warning` is about. */
    focus(warning: MockupWarning): void {
      const warned = warnedNode(warning.block ?? warning.path);
      const page = warned && options.spec.value?.pages[warned.page];
      if (!warned || !page) return;
      pending.value = { page: page.id, node: warned.node };
      if (options.pageId.value !== page.id) options.openPage(page.id);
    },
  };
}
