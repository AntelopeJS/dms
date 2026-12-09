import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { isOptionalString, isRecord } from "./recordGuards";

/** A sketch the sidebar draws among its widgets in every page of the mockup. */
export interface MockupSidebarWidget {
  id: string;
  title?: string;
  /** Checked markup: empty when the spec's was refused. */
  html: string;
  css?: string;
  /** Frame height in CSS pixels. */
  height: number;
}

/** What the mockup adds to the sidebar beside its pages. */
export interface MockupSidebar {
  widgets: MockupSidebarWidget[];
}

function isSidebarWidget(
  value: Parameters<typeof isRecord>[0],
): value is MockupSidebarWidget {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isOptionalString(value.title) &&
    isString(value.html) &&
    isOptionalString(value.css) &&
    isNumber(value.height)
  );
}

/** Whether `value` is the sidebar a state carries, every widget of it checked. */
export function isSidebar(
  value: Parameters<typeof isRecord>[0],
): value is MockupSidebar {
  return (
    isRecord(value) &&
    Array.isArray(value.widgets) &&
    value.widgets.every(isSidebarWidget)
  );
}
