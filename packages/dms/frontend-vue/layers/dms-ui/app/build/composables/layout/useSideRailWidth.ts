import { useMutationObserver, useResizeObserver } from "@vueuse/core";
import type { Ref } from "vue";

/**
 * A bar a module draws fixed on the right edge of the window, outside the
 * side panel host, as the entry to its panel. A module marks its bar with
 * `data-dms-side-rail` and places it like the panel, below the frame's
 * header: `top: var(--dms-side-panel-top, 0px)`, `bottom: 0` and
 * `inset-inline-end: 0`. `.dms-assistant-fold` is the assistant's own class,
 * for its versions whose bar carries no marker.
 *
 * @internal
 */
export const SIDE_RAIL_SELECTOR = "[data-dms-side-rail], .dms-assistant-fold";

/**
 * Set on `<html>` to the rail's width in px, `0px` while none is drawn or
 * declared. The surfaces of a frame below its header keep that much room free on their
 * right at any size, and the docked panel sits next to the rail.
 *
 * @internal
 */
export const SIDE_RAIL_WIDTH_VARIABLE = "--dms-side-rail-width";

/**
 * The width in px of the rail on the right edge, `declared` while none is
 * drawn. A module mounts its rail on its own, after the page, so the page
 * watches the document for it and for its size. The server renders no rail.
 *
 * @internal
 */
export function useSideRailWidth(
  declared: () => number,
): Readonly<Ref<number>> {
  const measured = ref<number | null>(null);
  const body = shallowRef<HTMLElement | null>(null);
  const rail = shallowRef<HTMLElement | null>(null);

  function findRail(): void {
    rail.value = document.querySelector<HTMLElement>(SIDE_RAIL_SELECTOR);
  }

  function measure(): void {
    measured.value = rail.value
      ? Math.round(rail.value.getBoundingClientRect().width)
      : null;
  }

  onMounted(() => {
    body.value = document.body;
    findRail();
  });
  useMutationObserver(body, findRail, { childList: true, subtree: true });
  useResizeObserver(rail, measure);
  watch(rail, measure);
  return computed(() => measured.value ?? declared());
}
