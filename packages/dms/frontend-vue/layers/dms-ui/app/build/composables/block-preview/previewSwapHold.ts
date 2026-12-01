import { replaceCanvases } from "./previewCapture";

/** How long the preview keeps the page it drew on screen for a page that is not drawn yet, which is the longest the viewer waits for it. */
export const SWAP_HOLD_TIMEOUT_MS = 2_000;

/** The attribute that tells the held copy of the page from the page. */
export const SWAP_HOLD_ATTRIBUTE = "data-dms-preview-swap-hold";

const DATA_ATTRIBUTE_PREFIX = "data-dms-";
const SKELETON_CLASS = "animate-pulse";

/**
 * A copy of `frame` that stands in for it: the same markup under the
 * document's own styles, with the attributes the preview finds blocks by and
 * the skeletons' animation taken off, so that nothing that measures the page
 * reads the copy as the page.
 */
function heldCopy(frame: HTMLElement): HTMLElement | undefined {
  const copy = frame.cloneNode(true);
  if (!(copy instanceof HTMLElement)) return undefined;
  replaceCanvases(frame, copy);
  for (const element of [copy, ...copy.querySelectorAll("*")]) {
    for (const name of element.getAttributeNames()) {
      if (name.startsWith(DATA_ATTRIBUTE_PREFIX)) element.removeAttribute(name);
    }
    element.classList.remove(SKELETON_CLASS);
    element.removeAttribute("id");
  }
  return copy;
}

/** What {@link createSwapHold} keeps. */
export interface SwapHold {
  /** Whether a page is held on screen now. */
  isHeld: () => boolean;
  /**
   * Puts a copy of `frame`, as it is drawn now, over it, until `release` or
   * {@link SWAP_HOLD_TIMEOUT_MS}, so the page it draws next shows only once it
   * is drawn. A hold already in place stays as it is: it holds the page
   * on screen, not the one drawn since.
   */
  begin: (frame: HTMLElement) => void;
  /** Takes the copy away, to show the page under it. */
  release: () => void;
}

/**
 * Keeps the page the preview drew on screen while the next one draws: a page
 * that mounts shows its blocks loading before it shows them drawn, which a
 * viewer that swaps one page for another must not see. `onRelease` is called
 * each time a hold ends, by `release` or by its time limit.
 */
export function createSwapHold(onRelease: () => void): SwapHold {
  let copy: HTMLElement | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function release(): void {
    if (!copy) return;
    clearTimeout(timer);
    copy.remove();
    copy = undefined;
    onRelease();
  }

  return {
    isHeld: () => copy !== undefined,
    begin(frame) {
      if (copy) return;
      const box = frame.getBoundingClientRect();
      const held = heldCopy(frame);
      if (!held) return;
      const holder = document.createElement("div");
      holder.setAttribute(SWAP_HOLD_ATTRIBUTE, "");
      holder.setAttribute("aria-hidden", "true");
      holder.inert = true;
      Object.assign(holder.style, {
        position: "absolute",
        top: `${box.top + window.scrollY}px`,
        left: `${box.left + window.scrollX}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
        overflow: "hidden",
        zIndex: "2147483647",
        pointerEvents: "none",
        background: "var(--ui-bg, inherit)",
      });
      Object.assign(held.style, {
        width: `${box.width}px`,
        height: `${box.height}px`,
        minHeight: `${box.height}px`,
        margin: "0",
      });
      holder.append(held);
      document.body.append(holder);
      copy = holder;
      timer = setTimeout(release, SWAP_HOLD_TIMEOUT_MS);
    },
    release,
  };
}
