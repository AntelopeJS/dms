import { ownValue } from "#dms-core/app/utils/own-value";
import type { TableProps, Data } from "../../../types/table";
import type {
  TableViewConfig,
  TableViewDisplayConfig,
} from "../../../composables/table-view/types";
import {
  TABLE_DISPLAY_ID,
  KANBAN_DISPLAY_ID,
  GROUPED_DISPLAY_ID,
} from "../../../composables/table-view/types";
import type { FormContainerType, FormDrawerDirection } from "./types";
import { buildInitialColumnVisibility } from "./utils/columnVisibility";
import type { TableViewFormPages } from "./utils/formTexts";

const BUILTIN_DISPLAYS: Record<
  TableViewDisplayConfig["id"],
  Pick<TableViewDisplayConfig, "selfManagedData" | "capabilities">
> = {
  [TABLE_DISPLAY_ID]: { capabilities: { columnManagement: true } },
  [KANBAN_DISPLAY_ID]: { selfManagedData: true, capabilities: { tabs: false } },

  [GROUPED_DISPLAY_ID]: {
    capabilities: { columnManagement: true, sorting: false },
  },
};

const withBuiltinDefaults = (
  entry: TableViewDisplayConfig,
): TableViewDisplayConfig => {
  const builtin = ownValue(BUILTIN_DISPLAYS, entry.id);
  if (!builtin) return entry;

  const capabilities =
    entry.capabilities || builtin.capabilities
      ? { ...builtin.capabilities, ...entry.capabilities }
      : undefined;
  return {
    ...entry,
    selfManagedData: entry.selfManagedData ?? builtin.selfManagedData,
    capabilities,
  };
};

export interface FormContainer {
  type: FormContainerType;
  size?: ModalSize;
  /** The edge a `drawer` slides in from; `bottom` without one. */
  direction?: FormDrawerDirection;
  /** Titles and descriptions of the add, edit and details forms. */
  pages?: TableViewFormPages;
}

/**
 * Page-mode form URLs resolved by the server, placeholders included: the `:id`
 * of the row, and those the slug of the carrying page contributes.
 */
export interface FormPageUrls {
  new: string;
  edit: string;
  view: string;
}

const ROW_ID_PLACEHOLDER = ":id";

/**
 * Turn a serialized form page URL into the one to navigate to. The row id
 * takes the last `:id` — the form slug contributes it after the slug of the
 * carrying page, so an earlier one belongs to that page — and the params of
 * the current route fill whatever placeholder is left. The row id is
 * percent-encoded; a route param already is, as the address holds it.
 */
export const fillFormPageUrl = (
  url: string,
  routeParams?: Record<string, string>,
  itemId?: string,
): string => {
  let filled = url;
  const rowIdAt = url.lastIndexOf(ROW_ID_PLACEHOLDER);
  if (itemId !== undefined && rowIdAt >= 0) {
    filled =
      url.slice(0, rowIdAt) +
      encodeURIComponent(itemId) +
      url.slice(rowIdAt + ROW_ID_PLACEHOLDER.length);
  }
  for (const [param, value] of Object.entries(routeParams ?? {})) {
    filled = filled.replace(new RegExp(`:${param}(?![\\w])`, "g"), () => value);
  }
  return filled;
};

export const useTableViewConfig = <T extends Data>(
  config: TableViewConfig<T>,
) => {
  const { processI18n } = useTranslation();

  const allColumns = computed(() => config.columns);

  const listableColumns = computed(() =>
    allColumns.value
      .filter((col) => col.listable)
      .map((col) => ({ ...col, header: processI18n(col.header) })),
  );

  const resolvedDisplays: TableViewDisplayConfig[] = (
    config.displays ?? [{ id: TABLE_DISPLAY_ID }]
  ).map(withBuiltinDefaults);

  const defaultDisplay =
    config.defaultDisplay ?? resolvedDisplays[0]?.id ?? TABLE_DISPLAY_ID;

  const initialVisibility = buildInitialColumnVisibility(config.columns ?? []);

  const tableProps = computed<Partial<TableProps<T>>>(() => ({
    caption: processI18n(config.caption ?? ""),
    maxHeight: config.maxHeight,
    rowIdKey: config.rowIdKey,
    labelKey: config.labelKey,
    rowActions: config.rowActions,
    rowClick: config.rowClick,
    customNavItems: config.customNavItems,
    componentId: config.componentId,
    formContainer: config.formContainer,
    formPages: config.formPages,
    routeParams: config.routeParams,
    data: config.data,
    loading: config.loading,
    orderOptions: config.orderOptions,
    sizingOptions: config.sizingOptions,
    globalFilterOptions: config.globalFilterOptions,
    columnFiltersOptions: config.columnFiltersOptions,
    sortingOptions: config.sortingOptions,
    expandedOptions: config.expandedOptions,
    rowSelectionOptions: config.rowSelectionOptions,
    paginationOptions: config.paginationOptions,
    defaultSort: config.defaultSort,
  }));

  return {
    allColumns: allColumns.value,
    listableColumns: listableColumns.value,
    initialVisibility,
    tableProps,
    location: config.location,
    caption: config.caption,
    labelKey: config.labelKey,
    enableTableExport: config.enableTableExport,
    enableTableImport: config.enableTableImport,
    archiveMode: config.archiveMode,
    defaultFilters: config.defaultFilters,
    customButtons: config.customButtons,
    formComponents: config.formComponents,
    formContainer: config.formContainer,
    formPages: config.formPages,
    componentId: config.componentId,
    pageId: config.pageId,
    defaultSort: config.defaultSort,
    queryParamFilters: config.queryParamFilters,
    routeParamFilters: config.routeParamFilters,
    routeParams: config.routeParams,
    tabs: config.tabs,
    resolvedDisplays,
    defaultDisplay,
  };
};
