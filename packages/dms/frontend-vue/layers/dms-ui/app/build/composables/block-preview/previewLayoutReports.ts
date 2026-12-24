import type { ShallowRef } from "vue";
import { previewLayoutMessage } from "../../utils/blockPreviewMessages";
import { blockRects, documentRect, itemRects } from "./previewGeometry";
import { postToParent } from "./previewParent";

/**
 * Calls `onChange` when the blocks under `root` may have moved without the
 * frame changing height: a block mounting after the first draw (lazy
 * components, data arriving), or the blocks growing inside a frame held at
 * its floor height.
 */
export function observeBlocks(
  root: HTMLElement,
  onChange: () => void,
): () => void {
  const mutations = new MutationObserver(onChange);
  mutations.observe(root, { childList: true, subtree: true });
  const sizes = new ResizeObserver(onChange);
  sizes.observe(root);
  return () => {
    mutations.disconnect();
    sizes.disconnect();
  };
}

/**
 * Posts where each block sits, and the box of `root`, the page's own content,
 * while `isReporting`, at the next frame, and only when it differs from the
 * last post unless a report forces it. Each post names `renderId()`, the last
 * render the preview received.
 */
export function layoutReporter(
  isReporting: () => boolean,
  renderId: () => number | undefined,
  root: Readonly<ShallowRef<HTMLElement | null>>,
) {
  let frame: number | undefined;
  let lastLayout: string | undefined;
  let isForced = false;
  return {
    report: (force = false): void => {
      if (!isReporting()) return;
      isForced ||= force;
      if (frame !== undefined) return;
      frame = window.requestAnimationFrame(() => {
        frame = undefined;
        const forced = isForced;
        isForced = false;
        if (!isReporting()) return;
        const blocks = blockRects();
        const items = itemRects();
        const content = root.value && documentRect(root.value);
        const layout = JSON.stringify([blocks, items, content]);
        if (!forced && layout === lastLayout) return;
        lastLayout = layout;
        postToParent(
          previewLayoutMessage(
            blocks,
            renderId(),
            items,
            content?.width ? content : undefined,
          ),
        );
      });
    },
    cancel: (): void => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    },
  };
}
