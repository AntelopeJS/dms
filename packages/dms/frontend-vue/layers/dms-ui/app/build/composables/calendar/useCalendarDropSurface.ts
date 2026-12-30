import { onBeforeUnmount, onMounted, type Ref } from "vue";
import type {
  CalendarDropTarget,
  CalendarSurfaceViewport,
} from "./calendarDragModel";
import type { CalendarContext } from "./calendarModel";

/** Options for registering a calendar view's drag drop surface. */
export interface CalendarDropSurfaceOptions {
  el: Ref<HTMLElement | null>;
  resolve: (x: number, y: number) => CalendarDropTarget | null;
  scroller?: () => HTMLElement | null;
  header?: Ref<HTMLElement | null>;
  leftInset?: () => number;
}

/** Registers a view's drop surface with the calendar drag engine on mount and unregisters it on unmount. */
export function useCalendarDropSurface(
  ctx: CalendarContext,
  options: CalendarDropSurfaceOptions,
): void {
  let unregister: (() => void) | undefined;
  onMounted(() => {
    const el = options.el.value;
    if (!el) return;
    const scroller = options.scroller ? options.scroller() : el;
    const viewport =
      scroller && (options.header || options.leftInset)
        ? (): CalendarSurfaceViewport => {
            const box = scroller.getBoundingClientRect();
            const headerBottom =
              options.header?.value?.getBoundingClientRect().bottom ?? box.top;
            return {
              top: Math.max(box.top, headerBottom),
              left: box.left + (options.leftInset?.() ?? 0),
              right: box.right,
              bottom: box.bottom,
            };
          }
        : undefined;
    unregister = ctx.drag.registerSurface({
      el,
      resolve: options.resolve,
      scroller: scroller ?? undefined,
      viewport,
    });
  });
  onBeforeUnmount(() => unregister?.());
}
