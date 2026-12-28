import { HTTPResult } from "@antelopejs/interface-api";
import type {
  ValueProxy,
  ValueProxyOrValue,
} from "@antelopejs/interface-database";

const HTTP_BAD_REQUEST = 400;

/** @internal Refuses a filter value that is not the number or the date its mode compares with. */
export function refuseFilterValue(value: string): never {
  throw new HTTPResult(HTTP_BAD_REQUEST, {
    message: "$dms.refusals.table.filter_value_invalid",
    params: { value },
  });
}

/** @internal Keeps `comparison` to the rows whose value is set. */
export function whenValueSet(
  proxy: ValueProxy<unknown>,
  comparison: ValueProxyOrValue<boolean>,
): ValueProxyOrValue<boolean> {
  return proxy.default(null).ne(null).and(comparison);
}
