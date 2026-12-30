import {
  isDockWidget,
  isTopBarAction,
  type PreviewDockWidget,
  type PreviewTopBarAction,
} from "./blockPreviewNavigation";
import { isRecord } from "./recordGuards";

/** What the mockup adds to the dashboard's header beside its pages. */
export interface MockupTopBarState {
  actions: PreviewTopBarAction[];
}

/** What the mockup adds to the dashboard's dock beside its pages. */
export interface MockupDockState {
  widgets: PreviewDockWidget[];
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
