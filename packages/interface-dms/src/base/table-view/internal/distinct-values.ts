/** @internal @packageDocumentation */
import type { RequestContext } from "@antelopejs/interface-api";
import { AsyncProxy } from "@antelopejs/interface-core";
import type { DataControllerInstance } from "@antelopejs/interface-data-api";
import type { User } from "../../../auth/db";
import type { ColumnValues } from "./data-functions";

type DistinctWithSearch = (
  thisObj: DataControllerInstance,
  ctx: RequestContext,
  columns: string[],
  user?: User,
  permissions?: Set<string>,
) => Promise<ColumnValues[]>;

/**
 * The distinct values of each column over every row a list request reads,
 * its filters and archive view included: at most `MAX_COLUMN_VALUES + 1`
 * read per column. A column the controller does not list answers nothing.
 *
 * @internal
 */
export const distinctWithSearch = new AsyncProxy<DistinctWithSearch>();
