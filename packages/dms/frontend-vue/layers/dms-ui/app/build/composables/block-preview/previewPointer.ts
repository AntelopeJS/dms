import { onBeforeUnmount, onMounted } from "vue";
import {
  previewPressMessage,
  previewZoomMessage,
} from "../../utils/blockPreviewMessages";
import { postToParent } from "./previewParent";

/** Hands the embedding viewer a Ctrl or ⌘ wheel turn, and keeps the browser from zooming the page itself. */
function forwardZoom(event: WheelEvent): void {
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  postToParent(
    previewZoomMessage({
      deltaX: event.deltaX,
      deltaY: event.deltaY,
      deltaMode: event.deltaMode,
      x: event.pageX,
      y: event.pageY,
    }),
  );
}

/** Forwards the zoom wheel while the preview is mounted, when `isEnabled`. */
export function useZoomForwarding(isEnabled: boolean): void {
  const listener = { capture: true, passive: false } as const;
  onMounted(() => {
    if (isEnabled) window.addEventListener("wheel", forwardZoom, listener);
  });
  onBeforeUnmount(() => {
    window.removeEventListener("wheel", forwardZoom, listener);
  });
}

/** The presses `dismiss` makes, which are the parent's and not the frame's own. */
const dismissPresses = new WeakSet<Event>();

/** Presses the frame's document outside any menu, which closes the menus and popovers it holds. */
export function pressOutsideMenus(): void {
  const press = new PointerEvent("pointerdown", { bubbles: true });
  dismissPresses.add(press);
  document.documentElement.dispatchEvent(press);
}

/** Reports a press of the frame's own document to the parent, never one `dismiss` made. */
export function onPress(event: PointerEvent): void {
  if (dismissPresses.has(event)) return;
  postToParent(previewPressMessage(event.button));
}
