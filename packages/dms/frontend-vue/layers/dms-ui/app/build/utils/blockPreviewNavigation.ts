import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { isMockupTenants, type MockupTenant } from "./mockupTenants";
import { isOptionalString, isRecord } from "./recordGuards";

/** One entry of the sidebar the preview draws around the blocks. */
export interface PreviewNavigationItem {
  id: string;
  label: string;
  icon?: string;
}

/** A category of the sidebar: the header its entries are listed under. */
export interface PreviewNavigationCategory {
  id: string;
  title: string;
  icon?: string;
}

/** A section of the sidebar: a category and its entries, or the default section's entries. */
export interface PreviewNavigationSection {
  /** None for the default section, which holds the pages without a category. */
  category?: PreviewNavigationCategory;
  items: PreviewNavigationItem[];
}

/**
 * A module of the app, a menu root under the app's own menu: its icon and
 * title, then its root pages as a section with no category and each of its
 * categories with their pages.
 */
export interface PreviewNavigationModule {
  id: string;
  title: string;
  icon: string;
  sections: PreviewNavigationSection[];
}

/** How many rows of a tenant-scoped entity the active tenant sees, out of all of them. */
export interface PreviewHiddenRows {
  entity: string;
  shown: number;
  total: number;
}

/**
 * SaaS mode as the sidebar and the banner draw it: the workspaces the
 * switcher lists, the id of the active one, and the rows its page hides.
 */
export interface PreviewWorkspace {
  tenants: MockupTenant[];
  active: string;
  hidden: PreviewHiddenRows[];
}

function isHiddenRows(value: unknown): value is PreviewHiddenRows {
  return (
    isRecord(value) &&
    isString(value.entity) &&
    isNumber(value.shown) &&
    Number.isFinite(value.shown) &&
    isNumber(value.total) &&
    Number.isFinite(value.total)
  );
}

/** Whether `value` is a workspace a sidebar may carry: its tenants and the rows it hides, each read. */
export function isPreviewWorkspace(value: unknown): value is PreviewWorkspace {
  return (
    isRecord(value) &&
    isMockupTenants(value.tenants) &&
    isString(value.active) &&
    Array.isArray(value.hidden) &&
    value.hidden.every(isHiddenRows)
  );
}

function isNavigationItem(value: unknown): value is PreviewNavigationItem {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.label) &&
    isOptionalString(value.icon)
  );
}

function isNavigationCategory(
  value: unknown,
): value is PreviewNavigationCategory {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isOptionalString(value.icon)
  );
}

export function isNavigationSection(
  value: unknown,
): value is PreviewNavigationSection {
  return (
    isRecord(value) &&
    (value.category === undefined || isNavigationCategory(value.category)) &&
    Array.isArray(value.items) &&
    value.items.every(isNavigationItem)
  );
}

export function isNavigationModule(
  value: unknown,
): value is PreviewNavigationModule {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isString(value.icon) &&
    Array.isArray(value.sections) &&
    value.sections.every(isNavigationSection)
  );
}
