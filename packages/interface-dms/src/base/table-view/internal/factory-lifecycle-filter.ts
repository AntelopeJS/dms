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
import { serveTableViewEmbeds } from "./embedded-blocks";

type FilterArguments = Parameters<
  Parameters<ComponentBuilder<TableViewOptionsSerialized>["onFilter"]>[0]
>;

interface FilterDeclarations<T extends object> {
  declaredOptions: TableViewOptions<T>;
  meta: TableViewMeta;
  /** The writes the controller mounts a route for: nobody is offered the others. */
  mountedWrites: Record<"new" | "edit" | "delete", boolean>;
  /** The forms that open a hand-written page, which saves through a route of its own. */
  customFormPages: Record<"new" | "edit", boolean>;
  /** The columns the options and the tabs read from the rows, when they read any. */
  columnValues?: TableViewColumnValues;
}

/** @internal */
export async function filterTableViewOptions<T extends object>(
  declarations: FilterDeclarations<T>,
  request: FilterArguments,
): Promise<TableViewOptionsSerialized> {
  const {
    declaredOptions,
    meta,
    mountedWrites,
    customFormPages,
    columnValues,
  } = declarations;
  const [permissions, options, permissionId, context] = request;
  const held = await resolveTableViewGrants(permissions, permissionId);
  const grants = {
    ...held,
    add: held.add && (mountedWrites.new || customFormPages.new),
    edit: held.edit && (mountedWrites.edit || customFormPages.edit),
    delete: held.delete && mountedWrites.delete,
  };
  const savesEdits = grants.edit && mountedWrites.edit;

  const adaptedFormComponents = {
    new:
      grants.add && mountedWrites.new ? options.formComponents.new : undefined,
    edit: savesEdits ? options.formComponents.edit : undefined,
    view: grants.view ? options.formComponents.view : undefined,
  };

  const adaptedRowActions = adaptRowActions({
    rowActions: options.rowActions,
    archiveMode: options.archiveMode,
    grants,
    custom: await resolveCustomRowActions(
      permissions,
      declaredOptions.rowActions?.custom,
      options.rowActions?.custom,
      permissionId,
      context,
    ),
    controllerRules: meta.controllerRowActionRules,
  });

  const adaptedCustomButtons = await resolveCustomButtons(
    permissions,
    declaredOptions.customButtons,
    options.customButtons,
    permissionId,
    context,
  );

  const adaptedTabs = await resolveTableViewTabs(
    permissions,
    declaredOptions.tabs,
    options.tabs,
    permissionId,
  );

  const adaptedViews = await resolveTableViewViews(
    permissions,
    declaredOptions.views,
    options.views,
    permissionId,
  );

  const served = await serveTableViewEmbeds(
    declaredOptions,
    {
      ...options,
      enableTableExport: options.enableTableExport && grants.export,
      enableTableImport: options.enableTableImport && grants.add,
      formComponents: adaptedFormComponents,
      inlineEdit: savesEdits ? options.inlineEdit : undefined,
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
