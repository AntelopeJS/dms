import type { ComputedRef, Ref } from "vue";
import type { CalendarDayKey, CalendarOccurrence } from "./calendarModel";

/** Where the pointer is over a view, snapped. */
export interface CalendarDropTarget {
  day: CalendarDayKey;
  /** Minutes from midnight; absent over a day cell (month view, all-day row). */
  minutes?: number;
  /** Over the all-day row or a day cell. */
  allDay?: boolean;
  /**
   * Over the time grid's all-day row: a timed event dropped here becomes an
   * all-day one. Over any other day alone (a month cell) an event keeps its
   * kind and its time of day.
   */
  asAllDay?: boolean;
  /**
   * The instant under the pointer, epoch ms, where the view knows it (a
   * key's move). It tells apart the two 02:30 of a fall-back day, which
   * `day` + `minutes` cannot; snapped like `minutes` on a click.
   */
  instant?: number;
  /**
   * Where the unit under the pointer ends, epoch ms, in a view whose columns
   * are units (a slot of a `timeline`): `instant` is then its start. A range
   * created over it, and the end of an event resized to it, end here.
   */
  unitEnd?: number;
  /** The resource whose column or row is under the pointer, in a `resources` or `timeline` view. */
  resourceId?: string;
}

/** What a view reports a point is over. Each view registers one surface per scrolling area. */
export interface CalendarDropSurface {
  el: HTMLElement;
  /**
   * Where the pointer is. Report the raw time under it (`minutes` need not
   * be snapped: the drag engine snaps, and keeps the grab point of a move).
   */
  resolve: (clientX: number, clientY: number) => CalendarDropTarget | null;
  /** The element that scrolls near its edges while dragging. Defaults to `el` or its first scrolling ancestor. */
  scroller?: HTMLElement;
  /**
   * The part of the scroller where the surface shows, in client pixels (the
   * time grid's body under its sticky header, beside its sticky gutter):
   * dragging near its edges scrolls. Defaults to the scroller's box.
   */
  viewport?: () => CalendarSurfaceViewport;
}

/** A visible box, in client pixels. */
export interface CalendarSurfaceViewport {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

export type CalendarDragKind = "move" | "resizeStart" | "resizeEnd" | "create";

/** The placement a drag would give, drawn by the views while dragging. */
export interface CalendarDragPreview {
  kind: CalendarDragKind;
  /** The occurrence moved or resized. */
  occurrenceKey?: string;
  start: number;
  end: number;
  allDay: boolean;
  /**
   * The resource whose column or row the placement is drawn in: where a move
   * drops, the resource a resize or a created range started in.
   */
  resourceId?: string;
}

/** The pointer drags of the calendar (move, resize, create). */
export interface CalendarDragController {
  preview: Ref<CalendarDragPreview | null>;
  /** A drag is past its threshold (a click is not a drag). */
  active: ComputedRef<boolean>;
  registerSurface: (surface: CalendarDropSurface) => () => void;
  /**
   * pointerdown on an event's body (`move`) or edge (`resizeStart` /
   * `resizeEnd`). `resourceId` is the resource of the column or row the chip
   * was grabbed in, in a `resources` or `timeline` view.
   */
  startOccurrence: (
    event: PointerEvent,
    occurrence: CalendarOccurrence,
    kind: "move" | "resizeStart" | "resizeEnd",
    resourceId?: string,
  ) => void;
  /** pointerdown on an empty spot: creates (`create.trigger: "drag"`). */
  startEmpty: (event: PointerEvent, target: CalendarDropTarget) => void;
  cancel: () => void;
  /**
   * The keyboard alternative on a focused event: Alt+↑/↓ moves it by the
   * snap, Alt+←/→ by a day, Alt+Shift+↑/↓ changes its end. True when the
   * key was one of them (the caller prevents its default).
   */
  nudge: (event: KeyboardEvent, occurrence: CalendarOccurrence) => boolean;
  /** The last drag result, for a polite live region of the block. */
  announcement: Ref<string>;
  /**
   * The occurrence being moved or resized, from the threshold to the drop:
   * its chip dims. Changes twice per drag, so chips read it, not `preview`.
   */
  draggingKey: ComputedRef<string | null>;
  /**
   * After a keyboard move, or the drop of an event whose chip had the focus:
   * the event whose chip takes the focus back once drawn at its new place.
   * That chip clears it.
   */
  refocusKey: Ref<string | null>;
}
