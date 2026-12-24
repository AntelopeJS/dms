import { GetMetadata } from "@antelopejs/interface-core";
import {
  type DataControllerInstance,
  GetDataControllerMeta,
} from "@antelopejs/interface-data-api";
import { isControllerClass } from "../../../utils/internal/controller-class";
import { isClass, isNull, isObject } from "../../../utils/internal/type-check";
import { TableViewMeta } from "../meta";
import { DEFAULT_ROW_ID_FIELD } from "../options";

const isInstance = (target: unknown): target is object =>
  isObject(target) && !isNull(target);

/** @internal */
export const getTableViewMetaFor = (target: unknown): TableViewMeta => {
  const owner = isInstance(target) ? target.constructor : undefined;
  if (!isClass(owner)) {
    throw new TypeError(
      "A table view's controller receiver must be an instance of a class",
    );
  }
  return GetMetadata(owner, TableViewMeta);
};

/**
 * The stored column a table view's rows are read and written at: the `dbName`
 * of its `rowIdKey`, `_id` by default.
 *
 * @internal
 */
export const storedRowIdKey = (controller: DataControllerInstance): string => {
  const rowIdKey =
    getTableViewMetaFor(controller).options.rowIdKey || DEFAULT_ROW_ID_FIELD;
  return GetDataControllerMeta(controller).fields[rowIdKey]?.dbName || rowIdKey;
};

/** @internal */
export const getControllerLocation = (target: unknown): string => {
  const owner = isInstance(target) ? target.constructor : undefined;
  if (!isControllerClass(owner)) {
    throw new TypeError(
      "A table view's controller receiver must be an instance of a Controller class",
    );
  }
  return owner.location;
};
