import { get } from "@nuxt/ui/runtime/utils/index.js";
import type { Data } from "../../../components/table/TableRoot.vue";

/** The id a row carries under `idKey`, as the string every row action takes. */
export const rowIdOf = (row: Data, idKey: string): string =>
  String(get(row, idKey));

/** The id a row carries under `idKey` as a string, or `undefined` when it carries none. */
export const rowKeyOf = (row: Data, idKey: string): string | undefined => {
  const id: unknown = get(row, idKey);
  return id === undefined || id === null ? undefined : rowIdOf(row, idKey);
};
