import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { isOptionalString, isRecord } from "./recordGuards";

/** A sketch a click opens in a popover, as the viewer draws it. */
export interface MockupPopoverState {
  /** Checked markup: empty when the spec's was refused. */
  html: string;
  css?: string;
  /** Frame height in CSS pixels. */
  height: number;
}

/** A button the mockup adds to the dashboard's header, on every page. */
export interface MockupTopBarActionState {
  id: string;
  icon: string;
  /** The tooltip and the accessible name. */
  label: string;
  /** `"dot"`, or the count the button carries. */
  badge?: "dot" | number;
  /** The id of the spec page a click opens. */
  page?: string;
  /** The sketch a click opens under the button. */
  popover?: MockupPopoverState;
}

/** What the mockup adds to the dashboard's header beside its pages. */
export interface MockupTopBarState {
  actions: MockupTopBarActionState[];
}

/** A chip the mockup adds to the dashboard's dock, on every page. */
export interface MockupDockWidgetState {
  id: string;
  icon: string;
  /** The chip's tooltip and accessible name. */
  label: string;
  badge?: "dot";
  /** The card the chip unfolds on hover: checked markup, empty when the spec's was refused. */
  html: string;
  css?: string;
  height: number;
  /** The sketch a click opens beside the chip. */
  popover?: MockupPopoverState;
}

/** What the mockup adds to the dashboard's dock beside its pages. */
export interface MockupDockState {
  widgets: MockupDockWidgetState[];
}

function isPopover(
  value: Parameters<typeof isRecord>[0],
): value is MockupPopoverState {
  return (
    isRecord(value) &&
    isString(value.html) &&
    isOptionalString(value.css) &&
    isNumber(value.height) &&
    Number.isFinite(value.height)
  );
}

function isOptionalPopover(value: Parameters<typeof isRecord>[0]): boolean {
  return value === undefined || isPopover(value);
}

function isActionBadge(value: Parameters<typeof isRecord>[0]): boolean {
  return (
    value === undefined ||
    value === "dot" ||
    (isNumber(value) && Number.isInteger(value) && value >= 1)
  );
}

function isTopBarAction(
  value: Parameters<typeof isRecord>[0],
): value is MockupTopBarActionState {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.icon) &&
    isString(value.label) &&
    isActionBadge(value.badge) &&
    isOptionalString(value.page) &&
    isOptionalPopover(value.popover)
  );
}

function isDockWidget(
  value: Parameters<typeof isRecord>[0],
): value is MockupDockWidgetState {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.icon) &&
    isString(value.label) &&
    (value.badge === undefined || value.badge === "dot") &&
    isPopover(value) &&
    isOptionalPopover(value.popover)
  );
}

/** Whether `value` is the top bar a state carries, every action of it checked. */
export function isTopBar(
  value: Parameters<typeof isRecord>[0],
): value is MockupTopBarState {
  return (
    isRecord(value) &&
    Array.isArray(value.actions) &&
    value.actions.every(isTopBarAction)
  );
}

/** Whether `value` is the dock a state carries, every widget of it checked. */
export function isDock(
  value: Parameters<typeof isRecord>[0],
): value is MockupDockState {
  return (
    isRecord(value) &&
    Array.isArray(value.widgets) &&
    value.widgets.every(isDockWidget)
  );
}
