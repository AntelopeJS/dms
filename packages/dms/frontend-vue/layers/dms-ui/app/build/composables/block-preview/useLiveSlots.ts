import { useDocumentVisibility } from "@vueuse/core";
import { ref, shallowRef, watch, type ComputedRef, type Ref } from "vue";
import type {
  CanvasView,
  ViewportSize,
} from "../../../components/flow-canvas/canvasCamera";
import { shownCapture } from "../../utils/mockupCaptures";
import {
  assignSlots,
  wantedLivePages,
  type OverviewFrame,
} from "../../utils/mockupOverview";
import type { OverviewCaptures } from "./useOverviewCaptures";

/** How many pages the overview draws live at once, each in an iframe of its own: the pages in view at the zoom where a frame is still worth drawing live, and the picked one. The others are shown as images. */
const LIVE_FRAMES = 5;

/** What the live slots read of the viewport: its size, once it has one. */
interface SlotViewport {
  size: Readonly<Ref<ViewportSize>>;
  hasSize: Readonly<Ref<boolean>>;
}

/** Whether the overview's canvas is on screen: open, while no page is, and not covered by another view, such as the DB explorer. */
interface SlotCanvas {
  isOpen: Readonly<Ref<boolean>>;
  isCovered: Readonly<Ref<boolean>>;
}

/** What the live slots are handed out by: where each frame sits, which is picked, which still need an image, and which lack the other scheme's. */
interface LiveSlotPages {
  frames: ComputedRef<OverviewFrame[]>;
  picked: Readonly<Ref<string | undefined>>;
  captured: OverviewCaptures;
}

/**
 * The pages drawn live while the overview is open: the picked page, the
 * frames in view while a frame is wide enough to be worth it, and the pages
 * with no image, or an out-of-date one on the screen
 * ({@link wantedLivePages}), in that order, each holding a slot, at most
 * {@link LIVE_FRAMES}. The iframes of the overview share the window's main
 * thread, so the pool grows by one iframe at a time, once every iframe it
 * has booted: the page nearest the middle draws first, and the canvas keeps
 * answering while the others boot. Each page draws once, is captured, and
 * keeps that image for as long as it is not drawn live. No page is handed a
 * slot before the server's captures were read, or failed to be, so a page
 * whose capture the server holds boots no iframe. While the camera
 * moves, the slots stay as they are, since an iframe drawing another page or
 * booting holds the main thread for a whole frame or more; they follow the
 * camera once it rests. While the overview is closed, a page is open and the
 * slots stay as they are too, iframes booted and all, so coming back to the
 * overview draws no boot; they follow the camera again once it opens. While
 * something covers the canvas (`isCovered`), whether the overview is open or
 * a page is, no slot holds a page, so no iframe stays loaded under it; once
 * it is gone, the pool grows again one iframe at a time.
 *
 * Once no page above needs an image in the scheme the dashboard is in, and the
 * camera rests, and the tab is not hidden, the slots the pages above leave free
 * draw the pages with no image in the other scheme, hidden, and capture them
 * ({@link OverviewCaptures.prefetch}), so that switching the scheme shows
 * every image at once; a page with no frame, which no iframe could draw, is
 * left out. They come before the pages in view, which show the
 * same image the live frame would, and after the picked page.
 */
export function useLiveSlots(
  { isOpen, isCovered }: SlotCanvas,
  { frames, picked, captured }: LiveSlotPages,
  camera: Readonly<Ref<CanvasView>>,
  isMoving: Readonly<Ref<boolean>>,
  viewport: SlotViewport,
) {
  const slots = ref<(string | undefined)[]>([]);
  const background = shallowRef<ReadonlySet<string>>(new Set());
  const booted = shallowRef<ReadonlySet<number>>(new Set());
  const visibility = useDocumentVisibility();
  watch(
    [
      isOpen,
      isCovered,
      frames,
      camera,
      isMoving,
      viewport.size,
      booted,
      picked,
      captured.captures,
      captured.keys,
      captured.otherKeys,
      captured.failed,
      captured.isSettled,
      visibility,
    ],
    () => {
      if (isCovered.value) {
        if (slots.value.length > 0) slots.value = [];
        if (background.value.size > 0) background.value = new Set();
        if (booted.value.size > 0) booted.value = new Set();
        return;
      }
      if (!isOpen.value) return;
      if (!viewport.hasSize.value || isMoving.value) return;
      if (!captured.isSettled.value) return;
      const needsCapture = (id: string) => {
        const key = captured.keys.value.get(id);
        return key !== undefined && captured.needsCapture(id, key);
      };
      const wanted = wantedLivePages({
        frames: frames.value,
        camera: camera.value,
        viewport: viewport.size.value,
        picked: picked.value,
        needsCapture,
        hasImage: (id) =>
          shownCapture(captured.captures.value, id, captured.scheme.value) !==
          undefined,
      });
      const isIdle = !wanted.some(needsCapture);
      const framed = new Set(frames.value.map(({ id }) => id));
      const prefetched =
        isIdle && visibility.value !== "hidden"
          ? captured.prefetch.value.filter(
              (id) => id !== picked.value && framed.has(id),
            )
          : [];
      const capacity = Math.min(LIVE_FRAMES, booted.value.size + 1);
      const next = assignSlots(
        slots.value,
        [
          ...new Set([
            ...wanted.filter((id) => id === picked.value),
            ...prefetched,
            ...wanted,
          ]),
        ],
        capacity,
      );
      if (next.some((id, index) => id !== slots.value[index])) {
        slots.value = next;
      }
      const hidden = new Set(prefetched.filter((id) => next.includes(id)));
      if (
        hidden.size !== background.value.size ||
        [...hidden].some((id) => !background.value.has(id))
      ) {
        background.value = hidden;
      }
    },
  );
  return {
    slots,
    background,
    booted: (slot: number) => {
      if (!booted.value.has(slot)) {
        booted.value = new Set(booted.value).add(slot);
      }
    },
  };
}
