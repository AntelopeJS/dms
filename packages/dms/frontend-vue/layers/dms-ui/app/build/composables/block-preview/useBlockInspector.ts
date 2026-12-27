import { onBeforeUnmount, watch, type Ref } from "vue";
import { atomAt } from "../../atoms/marker";
import { type CanvasAtom, canvasAtomOf } from "../../utils/canvasAtoms";
import {
  blockAnchorAt,
  blockAnchorElements,
  blockItemAt,
} from "../page/blockAnchors";
import type { BlockItemAddress } from "../../utils/blockItems";
import { PREVIEW_ROOT_ID_PREFIX } from "../../utils/blockPreview";
import { hasOpenDialog } from "../containers/closingLayers";
import {
  PREVIEW_HEADER_ATTRIBUTE,
  PREVIEW_NAVIGATION_ATTRIBUTE,
} from "./previewNavigation";

/** Attribute the hovered block's elements carry while inspecting, for the outline. */
export const INSPECT_TARGET_ATTRIBUTE = "data-dms-inspect-target";

/**
 * Pointer events a block would act on. While inspecting they stop at the
 * window, before the page: `click` selects, `dblclick` opens the block, the
 * rest is swallowed so a press, a menu trigger or a drag handle does nothing.
 * The sidebar and the module store a mockup draws keep their clicks.
 */
const SWALLOWED_EVENTS = [
  "pointerdown",
  "mousedown",
  "mouseup",
  "click",
  "dblclick",
];

interface InspectorOptions {
  enabled: Readonly<Ref<boolean>>;
  /**
   * Called with the layout path of the block a click landed in, the innermost
   * atom of the canvas it landed on inside that block, and the item of its
   * static items the click landed in, when it did.
   */
  onSelect: (path: string, atom?: CanvasAtom, item?: BlockItemAddress) => void;
  /** Called when a click landed on the page header, which is in no block. */
  onSelectHeader?: () => void;
  /** Called when a click landed on the page in no block and not on its header: the empty space around its blocks. */
  onSelectPage?: () => void;
  /** Called with the layout path of a block double-clicked, and the element of the text the pointer is on when it is on one. */
  onOpen?: (path: string, text?: Element) => void;
  /** Whether the layout path names a built block, which a click does not pick. */
  isBuilt?: (path: string) => boolean;
  /** Called with a Ctrl or ⌘ click: true when it followed a link, which then picks nothing. */
  onFollow?: (event: MouseEvent) => boolean;
  /** Called with a click on a built block, or a Ctrl or ⌘ click on a block drawn read-only: it follows no link and picks nothing. */
  onFrozen?: () => void;
}

function isFollowClick(event: Event): event is MouseEvent {
  return (
    event.type === "click" &&
    event instanceof MouseEvent &&
    (event.ctrlKey || event.metaKey)
  );
}

/** A menu of the page, its submenus included; a tooltip or a popover is none. */
const MENU = '[role="menu"]';

/**
 * Whether the sidebar or the module store takes the event: it lands in one,
 * or in a menu it opened, which the body holds outside it. A block opens no
 * menu or dialog while inspecting, its trigger swallowed, so an open one is
 * theirs. While a modal dialog is open, such as the confirmation of an
 * install from the module store, it takes every pointer, its overlay
 * included; a dialog that covers nothing, as a floating prompt, takes none.
 * While a modal menu is open, the page takes no pointer and a click outside
 * it lands on `<html>`: the menu closes on it.
 */
function isInNavigation(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest(`[${PREVIEW_NAVIGATION_ATTRIBUTE}], ${MENU}`)) return true;
  const document = target.ownerDocument;
  if (hasOpenDialog(document)) return true;
  return (
    target === document.documentElement && document.querySelector(MENU) !== null
  );
}

/** The wrapper of a built block the preview draws read-only, with its inert content and the layer over it. */
const FROZEN_BLOCK = "[data-dms-preview-frozen]";
const FROZEN_CONTENT = "[data-dms-preview-frozen-content]";

/** The inert content under the frozen layer `target` is, which no anchor holds; undefined for any other target. */
function frozenContentUnder(target: EventTarget | null): Element | undefined {
  if (!(target instanceof Element)) return undefined;
  const content = target.closest(FROZEN_BLOCK)?.querySelector(FROZEN_CONTENT);
  return content && !content.contains(target) ? content : undefined;
}

function holds(element: Element, x: number, y: number): boolean {
  const box = element.getBoundingClientRect();
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
}

/**
 * The element of the content under a frozen layer the pointer of `event` is
 * on, as hit-testing would find it were the content not inert: the last, in
 * document order, whose box holds the pointer. The content's first element
 * when none does. Any other target as it is.
 */
function throughFrozenLayer(event: Event): EventTarget | null {
  const content = frozenContentUnder(event.target);
  if (!content || !(event instanceof MouseEvent)) return event.target;
  const under = [...content.querySelectorAll("*")]
    .filter((element) => holds(element, event.clientX, event.clientY))
    .at(-1);
  return under ?? content.firstElementChild ?? event.target;
}

function textAt(target: EventTarget | null): Element | undefined {
  return target instanceof Element && target.textContent?.trim()
    ? target
    : undefined;
}

function isFrozen(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(FROZEN_BLOCK) !== null;
}

function headerAt(target: EventTarget | null): Element | undefined {
  return target instanceof Element
    ? (target.closest(`[${PREVIEW_HEADER_ATTRIBUTE}]`) ?? undefined)
    : undefined;
}

function canvasAtomIn(
  path: string,
  target: EventTarget | null,
): CanvasAtom | undefined {
  const block = blockAnchorElements(path);
  let from = target instanceof Element ? target : null;
  for (let found = from && atomAt(from); found; found = from && atomAt(from)) {
    if (!block.some((element) => element.contains(found.root)))
      return undefined;
    for (const mark of found.marks) {
      const atom = canvasAtomOf(mark);
      if (atom) return atom;
    }
    from = found.root.parentElement;
  }
  return undefined;
}

function sameElements(left: Element[], right: Element[]): boolean {
  return (
    left.length === right.length &&
    left.every((element, index) => element === right[index])
  );
}

/**
 * Lets the page's blocks be picked by clicking. While `enabled`, the block
 * under the pointer is outlined and a click selects it instead of reaching it;
 * over an item of a list block's static items, the item is outlined and picked
 * in its block's place;
 * a Ctrl or ⌘ click on a link follows it instead. A click on the page that
 * lands on no block picks its header when it is on the header, and the page
 * itself when it is on the empty space around its blocks. Over a built block drawn read-only, the block of the spec drawn inside
 * it under the pointer is outlined and picked as any other; a click on the
 * built block itself picks nothing and tells it is read-only.
 * A block is found through the anchors `RecursiveComponent` registers by layout
 * path, so nothing is added to the rendered blocks and nothing runs until the
 * pointer moves.
 */
export function useBlockInspector(options: InspectorOptions): void {
  let outlined: Element[] = [];

  function outline(next: Element[]): void {
    if (sameElements(next, outlined)) return;
    for (const element of outlined) {
      element.removeAttribute(INSPECT_TARGET_ATTRIBUTE);
    }
    for (const element of next)
      element.setAttribute(INSPECT_TARGET_ATTRIBUTE, "");
    outlined = next;
  }

  function onPointerOver(event: Event): void {
    const header = headerAt(event.target);
    if (header) {
      outline([header]);
      return;
    }
    const target = throughFrozenLayer(event);
    const path = blockAnchorAt(target, PREVIEW_ROOT_ID_PREFIX);
    if (!path || options.isBuilt?.(path)) {
      outline([]);
      return;
    }
    const item = blockItemAt(target, path);
    outline(item ? [item.element] : blockAnchorElements(path));
  }

  let moved: Event | undefined;
  let frame: number | undefined;

  function onPointerMove(event: Event): void {
    if (!frozenContentUnder(event.target)) return;
    moved = event;
    frame ??= window.requestAnimationFrame(() => {
      frame = undefined;
      if (moved) onPointerOver(moved);
    });
  }

  function forgetMove(): void {
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    frame = undefined;
  }

  function onPointerLeave(): void {
    forgetMove();
    outline([]);
  }

  function onPageClick(target: EventTarget | null): void {
    if (headerAt(target)) options.onSelectHeader?.();
    else options.onSelectPage?.();
  }

  function onSwallowed(event: Event): void {
    if (isInNavigation(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    if (isFollowClick(event) && isFrozen(event.target)) {
      options.onFrozen?.();
      return;
    }
    if (isFollowClick(event) && options.onFollow?.(event)) return;
    const target = throughFrozenLayer(event);
    const path = blockAnchorAt(target, PREVIEW_ROOT_ID_PREFIX);
    if (!path) {
      if (event.type === "click") onPageClick(event.target);
      return;
    }
    if (options.isBuilt?.(path)) {
      if (event.type === "click") options.onFrozen?.();
      return;
    }
    if (event.type === "click") {
      const item = blockItemAt(target, path);
      options.onSelect(
        path,
        canvasAtomIn(path, target),
        item && { option: item.option, index: item.index },
      );
    }
    if (event.type === "dblclick") options.onOpen?.(path, textAt(target));
  }

  function start(): void {
    for (const type of SWALLOWED_EVENTS) {
      window.addEventListener(type, onSwallowed, true);
    }
    window.addEventListener("pointerover", onPointerOver, true);
    window.addEventListener("pointermove", onPointerMove, true);
    document.documentElement.addEventListener("pointerleave", onPointerLeave);
  }

  function stop(): void {
    for (const type of SWALLOWED_EVENTS) {
      window.removeEventListener(type, onSwallowed, true);
    }
    window.removeEventListener("pointerover", onPointerOver, true);
    window.removeEventListener("pointermove", onPointerMove, true);
    forgetMove();
    document.documentElement.removeEventListener(
      "pointerleave",
      onPointerLeave,
    );
    outline([]);
  }

  watch(options.enabled, (enabled) => (enabled ? start() : stop()), {
    flush: "sync",
  });
  onBeforeUnmount(stop);
}
