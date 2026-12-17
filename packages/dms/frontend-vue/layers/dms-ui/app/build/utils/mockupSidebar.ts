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

/** The workspace the sidebar header names, as the spec writes it. */
export interface MockupSidebarWorkspace {
  name: string;
  plan?: string;
}

/** What the mockup adds to the sidebar beside its pages. */
export interface MockupSidebar {
  widgets: MockupSidebarWidget[];
  workspace?: MockupSidebarWorkspace;
}

function isSidebarWorkspace(
  value: Parameters<typeof isRecord>[0],
): value is MockupSidebarWorkspace {
  return (
    isRecord(value) && isString(value.name) && isOptionalString(value.plan)
  );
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
    value.widgets.every(isSidebarWidget) &&
    (value.workspace === undefined || isSidebarWorkspace(value.workspace))
  );
}
