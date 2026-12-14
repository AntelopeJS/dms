import type { ComponentBuilder } from "../../../component";
import type { TableViewMeta } from "../meta";
import type { TableViewOptions, TableViewOptionsSerialized } from "../options";
import {
  adaptRowActions,
  resolveCustomButtons,
  resolveCustomRowActions,
  resolveTableViewGrants,
} from "./request-filter";
import { resolveTableViewTabs } from "./tabs";
import { resolveTableViewViews } from "./views";
import { type TableViewColumnValues, withColumnValues } from "./column-values";
import { serveTableViewEmbeds, type TableViewEmbeds } from "./embedded-blocks";

type FilterArguments = Parameters<
  Parameters<ComponentBuilder<TableViewOptionsSerialized>["onFilter"]>[0]
>;

interface FilterDeclarations<T extends object> {
  declaredCustomButtons: TableViewOptions<T>["customButtons"];
  declaredCustomRowActions: NonNullable<
    TableViewOptions<T>["rowActions"]
  >["custom"];
  declaredTabs: TableViewOptions<T>["tabs"];
  declaredViews: TableViewOptions<T>["views"];
  /** What the options embed besides the custom buttons and row actions. */
  declaredEmbeds: TableViewEmbeds<T>;
  meta: TableViewMeta;
  /** Whether the controller mounts a `new` route: without it nobody can add. */
  hasNewEndpoint: boolean;
  /** The columns the options and the tabs read from the rows, when they read any. */
  columnValues?: TableViewColumnValues;
}

/** @internal */
export async function filterTableViewOptions<T extends object>(
  declarations: FilterDeclarations<T>,
  request: FilterArguments,
): Promise<TableViewOptionsSerialized> {
  const {
    declaredCustomButtons,
    declaredCustomRowActions,
    declaredTabs,
    declaredViews,
    declaredEmbeds,
    meta,
    hasNewEndpoint,
    columnValues,
  } = declarations;
  const [permissions, options, permissionId, context] = request;
  const held = await resolveTableViewGrants(permissions, permissionId);
  const grants = { ...held, add: held.add && hasNewEndpoint };

  const adaptedFormComponents = {
    new: grants.add ? options.formComponents.new : undefined,
    edit: grants.edit ? options.formComponents.edit : undefined,
    view: grants.view ? options.formComponents.view : undefined,
  };

  const adaptedRowActions = adaptRowActions({
    rowActions: options.rowActions,
    archiveMode: options.archiveMode,
    grants,
    custom: await resolveCustomRowActions(
      permissions,
      declaredCustomRowActions,
      options.rowActions?.custom,
      permissionId,
      context,
    ),
    controllerRules: meta.controllerRowActionRules,
  });

  const adaptedCustomButtons = await resolveCustomButtons(
    permissions,
    declaredCustomButtons,
    options.customButtons,
    permissionId,
    context,
  );

  const adaptedTabs = await resolveTableViewTabs(
    permissions,
    declaredTabs,
    options.tabs,
    permissionId,
  );

  const adaptedViews = await resolveTableViewViews(
    permissions,
    declaredViews,
    options.views,
    permissionId,
  );

  const served = await serveTableViewEmbeds(
    declaredEmbeds,
    {
      ...options,
      enableTableExport: options.enableTableExport && grants.export,
      enableTableImport: options.enableTableImport && grants.add,
      formComponents: adaptedFormComponents,
      inlineEdit: grants.edit ? options.inlineEdit : undefined,
      rowActions: adaptedRowActions,
      customButtons: adaptedCustomButtons,
      tabs: adaptedTabs,
      views: adaptedViews,
    },
    permissions,
    permissionId,
    context,
  );
  return columnValues
    ? withColumnValues(columnValues, served, permissions, context)
    : served;
}
