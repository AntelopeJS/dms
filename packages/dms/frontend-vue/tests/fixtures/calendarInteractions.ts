import type { CalendarField } from "../../layers/dms-ui/app/types/calendar.generated";
import {
  clickAt,
  dragThrough,
  one,
  stubGridGeometry,
  weekPoint,
  type Point,
} from "./calendarHarness";

/** Week view with event details in a popover, shared by form tests. */
export const POPOVER_WEEK = {
  views: ["week" as const],
  editing: { details: { container: "popover" as const } },
};

/** Week view with popover details and custom form `fields`. */
export const withFields = (fields: CalendarField[]) => ({
  ...POPOVER_WEEK,
  editing: { ...POPOVER_WEEK.editing, fields },
});

/** Opens the edit form for event `e1` from its details popover. */
export async function editSprint(el: HTMLElement): Promise<void> {
  await clickAt(one(el, "[data-calendar-occurrence=e1]"), { x: 0, y: 0 });
  await clickAt(one(el, "[data-calendar-details-edit]"), { x: 0, y: 0 });
}

/** Stubs the grid geometry and clicks the grid body at `point`. */
export async function clickGridAt(
  el: HTMLElement,
  point: Point,
): Promise<void> {
  stubGridGeometry(el);
  await clickAt(one(el, "[data-calendar-grid-body]"), point);
}

/** Stubs the week grid geometry and clicks Tuesday at 15:10 to open a new-event form. */
export async function clickTuesdaySlot(el: HTMLElement): Promise<void> {
  await clickGridAt(el, weekPoint(1, 15 * 60 + 10));
}

/** Stubs the week grid geometry and drags `e1` from Monday 09:10 to Tuesday 11:10. */
export async function dragSprint(el: HTMLElement): Promise<void> {
  stubGridGeometry(el);
  await dragThrough(
    one(el, "[data-calendar-occurrence=e1]"),
    weekPoint(0, 9 * 60 + 10),
    weekPoint(1, 11 * 60 + 10),
  );
}

/** Whether `option` inside form `field` is pressed (`aria-pressed`). */
export const pressedOption = (
  el: ParentNode,
  field: string,
  option: string,
): string | null =>
  one(el, `[data-form-field=${field}] [data-option=${option}]`).ariaPressed;
