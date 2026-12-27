/**
 * What runs a row's click action (backend `TableViewRowClick`): a double-click
 * by default, a single click, or nothing.
 */
export type TableViewRowClick = "single" | "double" | "none";

/** A reason a pointer event on a row must not run its click action. */
type RowClickGuard = (event: MouseEvent) => boolean;

interface RowClickTrigger {
  eventType: string;
  guards: RowClickGuard[];
}

const DEFAULT_ROW_CLICK: TableViewRowClick = "double";

const ROW_CONTROL_SELECTOR = [
  "a",
  "button",
  "input",
  "select",
  "textarea",
  "label",
  "summary",
  "[role='button']",
  "[role='checkbox']",
  "[role='menuitem']",
  "[role='switch']",
  "[contenteditable='true']",
].join(", ");

const isRepeatClick: RowClickGuard = (event) => event.detail > 1;

const isOnRowControl: RowClickGuard = (event) => {
  const { target } = event;
  const control =
    target instanceof Element ? target.closest(ROW_CONTROL_SELECTOR) : null;
  if (!control) return false;
  const row = event.currentTarget;
  return !(row instanceof Node) || row.contains(control);
};

const endsTextSelection: RowClickGuard = () => {
  if (typeof window === "undefined") return false;
  const selection = window.getSelection();
  return !!selection && !selection.isCollapsed && selection.toString() !== "";
};

const ROW_CLICK_TRIGGERS: Record<TableViewRowClick, RowClickTrigger | null> = {
  double: { eventType: "dblclick", guards: [isOnRowControl] },
  single: {
    eventType: "click",
    guards: [isRepeatClick, isOnRowControl, endsTextSelection],
  },
  none: null,
};

/**
 * Whether `event`, a click or a double-click on a row, runs the row's click
 * action under the table's `rowClick` mode.
 */
export function isRowClickTrigger(
  mode: TableViewRowClick | undefined,
  event: MouseEvent,
): boolean {
  const trigger = ROW_CLICK_TRIGGERS[mode ?? DEFAULT_ROW_CLICK];
  if (!trigger || event.type !== trigger.eventType) return false;
  return !trigger.guards.some((guard) => guard(event));
}
