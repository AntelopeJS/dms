import type {
  ValueProxy,
  ValueProxyOrValue,
} from "@antelopejs/interface-database";
/** @internal Keeps `comparison` to the rows whose value is set. */
export function whenValueSet(
  proxy: ValueProxy<unknown>,
  comparison: ValueProxyOrValue<boolean>,
): ValueProxyOrValue<boolean> {
  return proxy.default(null).ne(null).and(comparison);
}
