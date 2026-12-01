import { type Ref, type ShallowRef, shallowRef, watch } from "vue";
import type {
  PreviewBlockRect,
  PreviewRect,
} from "../../utils/blockPreviewMessages";
import type { MockupPageState, MockupWarning } from "../../utils/mockup";
import type { MockupSpecDocument } from "../../utils/mockupSpec";
import { warnedNode } from "../../utils/mockupSpec";

/** The space kept above a block scrolled to, so its selection outline shows whole. */
const SCROLL_MARGIN = 24;

interface WarningFocusOptions {
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  /** The compiled pages the viewer draws. */
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  /** The id of the page the viewer was asked to open; none on the Overview. */
  requested: Readonly<Ref<string | undefined>>;
  openPage: (id: string) => void;
  selection: Ref<string | undefined>;
  /** The blocks the frame last reported, each where it is drawn. */
  rects: Readonly<ShallowRef<readonly PreviewBlockRect[]>>;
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

interface Scroll {
  node: string;
  /** The layout the frame reported for the page left behind, which places no block of this one. */
  stale?: readonly PreviewBlockRect[];
}

/**
 * The id of the drawn page that spec page `index` is part of: its own, or,
 * for a page merged into another one, that page's, which holds its paths.
 */
function drawnPageId(
  pages: readonly MockupPageState[],
  spec: MockupSpecDocument | undefined,
  index: number,
): string | undefined {
  const id = spec?.pages[index]?.id;
  if (pages.some((page) => page.id === id)) return id;
  const prefix = `/pages/${index}/`;
  return pages.find((page) =>
    Object.values(page.paths).some((pointer) => pointer.startsWith(prefix)),
  )?.id;
}

/**
 * Leads a warning to what it is about: opens its page, selects the block it
 * is in, and scrolls the canvas to the block once the frame drew that page.
 * A warning on the page alone, such as a missing description, opens the page
 * at its top with nothing selected.
 */
export function useMockupWarningFocus(options: WarningFocusOptions) {
  const pending = shallowRef<Target & Pick<Scroll, "stale">>();
  const scrolling = shallowRef<Scroll>();

  function scrollTo(top: number, left = 0): void {
    options.canvas.value?.scrollTo({
      top: Math.max(0, top),
      left: Math.max(0, left),
      behavior: "smooth",
    });
  }

  function land(): void {
    const target = pending.value;
    if (!target || options.requested.value !== target.page) return;
    pending.value = undefined;
    options.selection.value = target.node;
    if (target.node === undefined) {
      scrolling.value = undefined;
      scrollTo(0);
      return;
    }
    scrolling.value = { node: target.node, stale: target.stale };
  }

  watch([pending, options.requested], land, { flush: "post" });

  watch(
    [scrolling, options.selected, options.rects],
    ([scroll, block, rects]) => {
      if (!scroll) return;
      if (options.selection.value !== scroll.node) {
        scrolling.value = undefined;
        return;
      }
      const canvas = options.canvas.value;
      const stage = options.stage.value;
      if (!block || !canvas || !stage || rects === scroll.stale) return;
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
      if (!warned) return;
      const page = drawnPageId(
        options.pages.value,
        options.spec.value,
        warned.page,
      );
      if (!page) return;
      const opened = options.requested.value !== page;
      pending.value = {
        page,
        node: warned.node,
        ...(opened && { stale: options.rects.value }),
      };
      if (opened) options.openPage(page);
    },
  };
}
