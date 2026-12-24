import { GetMetadata } from "@antelopejs/interface-core";
import {
  DataAPIMeta,
  type FieldData,
} from "@antelopejs/interface-data-api/metadata";
import {
  DatumStaticMetadata,
  getMetadata,
} from "@antelopejs/interface-database-decorators";
import {
  type DataSourceOrigin,
  ListDataSources,
} from "@antelopejs/interface-dms/base/data-sources";
import {
  hiddenFieldsOf,
  keysReadingHiddenFields,
} from "@antelopejs/interface-dms/base/table-view/internal/hidden-fields";
import { TableViewMeta } from "@antelopejs/interface-dms/base/table-view/meta";
import { ownValue } from "../../utils/own-value";
import { routePath } from "./layouts";

/** A stored field a block's figures come from, as the exclusions of its resource name it. */
export interface FigureField {
  /** The resource's data route. */
  route: string;
  /** The field as declared, and every column of the resource that reads it. */
  names: readonly string[];
  /** Its model or a column over it keeps it from AI, in every workspace. */
  isHiddenInCode: boolean;
}

function storedFieldsOf(key: string, meta: FieldData | undefined): string[] {
  if (meta === undefined) return [key];
  return [meta.dbName ?? key, ...Object.values(meta.listable ?? {}).flat()];
}

function figureField(
  { resource }: DataSourceOrigin,
  field: string,
): FigureField | undefined {
  const datameta = GetMetadata(resource, DataAPIMeta);
  const { tableClass } = datameta;
  const own = ownValue(datameta.fields, field);
  const stored = storedFieldsOf(field, own);
  if (own === undefined) {
    const model = tableClass && getMetadata(tableClass, DatumStaticMetadata);
    if (!model || !Object.hasOwn(model.fields, field)) return undefined;
  }
  const readers = Object.entries(datameta.fields)
    .filter(([key, meta]) =>
      storedFieldsOf(key, meta).some((name) => stored.includes(name)),
    )
    .map(([key]) => key);
  const names = [...new Set([field, ...readers])];
  const { columns } = GetMetadata(resource, TableViewMeta);
  const hiddenKeys = keysReadingHiddenFields(datameta);
  const hiddenFields = hiddenFieldsOf(tableClass);
  return {
    route: resource.location,
    names,
    isHiddenInCode:
      stored.some((name) => hiddenFields.has(name)) ||
      names.some(
        (name) => hiddenKeys.has(name) || ownValue(columns, name)?.ai === false,
      ),
  };
}

/**
 * The stored fields a data route computes its figures from, as its
 * `RegisterDataSource` declaration names them. `undefined` when no
 * declaration says, or when one names a field its resource does not have:
 * nothing then proves that the figures read no field hidden from AI.
 */
export function figureFieldsOf(route: string): FigureField[] | undefined {
  const declared = ListDataSources().flatMap((source) =>
    source.computedFrom !== undefined && routePath(source.path) === route
      ? [source.computedFrom]
      : [],
  );
  if (declared.length === 0) return undefined;
  const fields: FigureField[] = [];
  for (const origin of declared.flat()) {
    for (const name of origin.fields) {
      const field = figureField(origin, name);
      if (field === undefined) return undefined;
      fields.push(field);
    }
  }
  return fields;
}
