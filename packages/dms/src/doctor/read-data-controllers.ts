import {
  ControllerMeta,
  type ControllerClass,
} from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import {
  TableViewMeta,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import { selectUrl } from "@antelopejs/interface-dms/base/data-types/internal/relation-endpoints";
import type { Component } from "@antelopejs/interface-dms/component";
import { GetPermission } from "@antelopejs/interface-dms/permissions";
import { GetPagePermissionIdsReaching } from "@antelopejs/interface-dms/page/registry";
import { pageMetadataByFullId } from "@antelopejs/interface-dms/page/internal/registry";
import { z } from "zod";
import type { DataControllerRecord } from "./inventory";

const SELECT_ENDPOINT = "select";
const LIST_ACTION = "list";
const EXPORT_ROUTE_KEYS = Object.keys(TableViewRoutes.ExportRoutes);

const SerializedColumns = z.object({
  options: z.object({
    columns: z.array(
      z.object({ id: z.string(), isVisible: z.boolean().optional() }),
    ),
  }),
});

/** A data controller before its source is located. */
export type DataControllerFacts = Omit<DataControllerRecord, "source">;

function dataMetaOf(controller: ControllerClass): DataAPIMeta | undefined {
  try {
    const meta = GetMetadata(controller, DataAPIMeta);
    return meta.tableClass ? meta : undefined;
  } catch {
    return undefined;
  }
}

/** The columns a mounted table view shows, `undefined` when its options cannot be read. */
function visibleColumnsOf(builder: Component): string[] | undefined {
  const parsed = SerializedColumns.safeParse(builder.componentInfo);
  if (!parsed.success) return undefined;
  return parsed.data.options.columns
    .filter((column) => column.isVisible !== false)
    .map((column) => column.id);
}

function fieldsListedAs(meta: DataAPIMeta, mode: string): string[] {
  return Object.entries(meta.fields)
    .filter(
      ([, field]) => field.listable && Object.hasOwn(field.listable, mode),
    )
    .map(([key]) => key);
}

/** Whether the model property is injected by a provider that reads no request. */
function modelIsFixed(controller: ControllerClass, meta: DataAPIMeta): boolean {
  if (meta.modelKey === undefined) return false;
  const properties = GetMetadata(controller, ControllerMeta).computed_props;
  if (!Object.hasOwn(properties, meta.modelKey)) return false;
  return properties[meta.modelKey].provider?.length === 0;
}

function mountingPages(builders: readonly Component[]): string[] {
  return [...pageMetadataByFullId.values()].flatMap((page) => {
    const mounts = builders.some(
      (builder) => page.ComponentPermissionIds(builder).length > 0,
    );
    const fullId = page.pageInfo?.fullId;
    return mounts && fullId !== undefined ? [fullId] : [];
  });
}

/**
 * The permission that lets every member read the select route of a controller:
 * the first of what `authorizeAction` requires for it (the table view's `list`
 * and the pages reaching the select URL) that is granted by default.
 */
async function selectGrantedBy(
  controller: ControllerClass,
  meta: DataAPIMeta,
  views: TableViewMeta,
): Promise<string | undefined> {
  if (!meta.endpoints[SELECT_ENDPOINT]) return undefined;
  const required = [
    ...views.actionPermissionIds(LIST_ACTION),
    ...GetPagePermissionIdsReaching(views.componentBuilders, [
      selectUrl(controller),
    ]),
  ];
  for (const id of required) {
    if ((await GetPermission(id))?.defaultGranted === true) return id;
  }
  return undefined;
}

async function factsOf(
  controller: ControllerClass,
  meta: DataAPIMeta,
): Promise<DataControllerFacts> {
  const views = GetMetadata(controller, TableViewMeta);
  const builders = views.componentBuilders;
  const columns = builders.flatMap((builder) => {
    const visible = visibleColumnsOf(builder);
    return visible === undefined ? [] : [visible];
  });
  const selectFields = fieldsListedAs(meta, "select");
  return {
    name: controller.name,
    tableName: meta.tableClass.name,
    modelFixed: modelIsFixed(controller, meta),
    selectFields,
    ...(selectFields.length > 0 && {
      selectGrantedBy: await selectGrantedBy(controller, meta, views),
    }),
    mountsExport: EXPORT_ROUTE_KEYS.every((key) => !!meta.endpoints[key]),
    exportedFields: fieldsListedAs(meta, "export"),
    visibleColumns: [...new Set(columns.flat())],
    mountedViews: columns.length,
    pages: mountingPages(builders),
  };
}

/** What the field and model checks read of a controller, `undefined` for one that is no data controller. */
export async function readDataController(
  controller: ControllerClass,
): Promise<DataControllerFacts | undefined> {
  const meta = dataMetaOf(controller);
  return meta ? await factsOf(controller, meta) : undefined;
}
