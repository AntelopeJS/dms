import { injectLocal } from "@vueuse/core";
import { computed, type ComputedRef, type ShallowRef } from "vue";
import type {
  TableSharedData,
  Data,
} from "../../components/table/TableRoot.vue";

/** Injects the table's reactive shared data, or `undefined` outside a table. */
export const useTableSharedData = <T extends Data>(): ComputedRef<
  TableSharedData<T> | undefined
> => {
  const context =
    injectLocal<ShallowRef<TableSharedData<T>>>("tableSharedData");
  return computed(() => context?.value);
};

export const useTableContext = <T extends Data>() => {
  const context =
    injectLocal<ShallowRef<TableSharedData<T>>>("tableSharedData");

  if (!context?.value) {
    throw new Error("useTableContext must be used within a Table component");
  }

  return context.value;
};
