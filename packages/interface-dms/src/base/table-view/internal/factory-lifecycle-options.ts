import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import type { FormBuilder } from "../../form-types";
import {
  hasSearchableFields,
  searchesHiddenFields,
} from "../../internal/searchable";
import type { TableViewMeta } from "../meta";
import type { TableViewOptions, TableViewOptionsSerialized } from "../options";
import {
  type FormPageKind,
  serializeCustomButtons,
  serializeExpandable,
  serializeRowActions,
  serializeTableViewDisplays,
} from "./factory-helpers";
import { eraseRowType } from "./erase-row-type";
import { serializeTableViewTabs } from "./tabs";
import { serializeTableViewViews } from "./views";
import { serializeEmptyStates, serializeFooter } from "./footer";
import { readColumnValuesInForm, tableViewColumnValues } from "./column-values";

interface SerializationState<T extends ControllerClass> {
  controller: T;
  meta: TableViewMeta;
  config: TableViewMeta["config"];
  forms: Record<FormPageKind, FormBuilder | undefined>;
  serializedExpandable: ReturnType<typeof serializeExpandable>;
  isExportEnabled: boolean;
  isImportEnabled: boolean;
}

/**
 * The options a table view registers, and what its filter reads for each
 * request: the declarations, and the columns its options read from the rows.
 * The forms it opens as pages of their own read those columns too.
 *
 * @internal
 */
export function serializeTableView<T extends ControllerClass>(
  declaredOptions: TableViewOptions<InstanceType<T>>,
  state: SerializationState<T>,
) {
  const { endpoints } = GetMetadata(state.controller, DataAPIMeta);
  const formPages =
    declaredOptions.formContainer?.type === "page"
      ? declaredOptions.formContainer.pages
      : undefined;
  const options = serializeTableViewOptions(declaredOptions, state);
  const columnValues = tableViewColumnValues(
    state.controller,
    options,
    declaredOptions.tabsFrom,
  );
  for (const form of Object.values(state.forms)) {
    if (form && columnValues) readColumnValuesInForm(columnValues, form);
  }
  return {
    options,
    declarations: {
      declaredOptions,
      meta: state.meta,
      mountedWrites: {
        new: !!endpoints.new,
        edit: !!endpoints.edit,
        delete: !!endpoints.delete,
      },
      customFormPages: {
        new: !!formPages?.new?.customPage,
        edit: !!formPages?.edit?.customPage,
      },
      columnValues,
    },
  };
}

function serializeTableViewOptions<T extends ControllerClass>(
  options: TableViewOptions<InstanceType<T>>,
  state: SerializationState<T>,
): TableViewOptionsSerialized {
  const {
    controller,
    meta,
    config,
    forms,
    serializedExpandable,
    isExportEnabled,
    isImportEnabled,
  } = state;
  const { new: newForm, edit: editForm, view: viewForm } = forms;
  return {
    ...withHiddenColumns(config, options.columns?.hidden),
    rowActions: options.rowActions
      ? serializeRowActions(options.rowActions)
      : undefined,
    caption: options.caption,
    density: options.density,
    maxHeight: options.maxHeight,
    rowClick: options.rowClick,
    expandable: serializedExpandable,
    enableTableExport: isExportEnabled,
    enableTableImport: isImportEnabled,
    rowIdKey: options.rowIdKey,
    labelKey: options.labelKey,
    formContainer: options.formContainer,
    archiveMode: options.archiveMode,
    archivedCountLabel: options.archivedCountLabel,
    defaultSort: options.defaultSort,
    pinnedRows: eraseRowType(options.pinnedRows),
    queryParamFilters: options.queryParamFilters,
    routeParamFilters: options.routeParamFilters,
    customButtons: serializeCustomButtons(options.customButtons),
    defaultFilters: options.defaultFilters,
    realtimeTopic: options.realtimeTopic,
    liveHold: options.liveHold,
    inlineEdit: options.inlineEdit,
    tabs: serializeTableViewTabs(options.tabs),
    views: serializeTableViewViews(options.views),
    layout: options.layout,
    searchable: hasSearchableFields(controller),
    ...(searchesHiddenFields(controller) && { searchableByAi: false }),
    searchPlaceholder: options.searchPlaceholder,
    searchShortcut: options.searchShortcut,
    quickFilters: options.quickFilters,
    pageSize: options.pageSize,
    pagination: options.pagination,
    reorder: options.reorder,
    footer: serializeFooter(controller.name, meta, options.footer),
    emptyStates: serializeEmptyStates(options.emptyStates),
    displays: serializeTableViewDisplays(options),
    defaultDisplay: options.defaultDisplay,
    mobileDisplay: options.mobileDisplay,
    formComponents: {
      new: newForm ? newForm.serializeSync() : undefined,
      edit: editForm ? editForm.serializeSync() : undefined,
      view: viewForm ? viewForm.serializeSync() : undefined,
    },
  };
}

/**
 * The controller's config with the columns a table view hides set to open
 * hidden, as a column declared `isVisible: false` does. The config is the
 * controller's, which other table views share: the table view gets a copy.
 */
function withHiddenColumns(
  config: TableViewMeta["config"],
  hidden: string[] = [],
): TableViewMeta["config"] {
  if (hidden.length === 0) return config;
  const hiddenIds = new Set(hidden);
  return {
    ...config,
    columns: config.columns.map((column) =>
      hiddenIds.has(column.id) ? { ...column, isVisible: false } : column,
    ),
  };
}
