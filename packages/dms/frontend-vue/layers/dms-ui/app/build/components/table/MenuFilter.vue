<script setup lang="ts" generic="T extends Data">
import { atomTheme } from "../../atoms/themeOverride";
import { atomMarker } from "../../atoms/marker";

import type { Data, TableFilter } from "./TableRoot.vue";
import { tv } from "../../utils/tv";
import type { SelectItem } from "@nuxt/ui";
import { useTableSharedData } from "../../composables/table/useTableContext";

const theme = tv({
  slots: {
    root: "divide-default divide-y-thin",
    form: "px-3 py-2",
    input: "mt-2 w-full",
    formActions: "flex gap-2 mt-2",
  },
});

const emit = defineEmits<{ submit: [] }>();

const tableSharedData = useTableSharedData<T>();
const { t } = useI18n();

const usedAccessorKeys = computed(() => {
  const filtersValue = tableSharedData.value?.columnFiltersState.value || [];
  return new Set(filtersValue.map((f) => f.accessorKey));
});

const columns = computed(() =>
  (tableSharedData.value?.labeledColumns.value || [])
    .filter((col) => col.column.getCanFilter())
    .map((col) => ({
      value: col.column.id,
      label: col.label,
      type: col.column.columnDef.type,
    })),
);

const availableColumns = computed(() =>
  columns.value.filter((col) => !usedAccessorKeys.value.has(col.value)),
);

const currentDataType = computed(() => {
  const column = columns.value.find(
    (col) => col.value === filterForm.value.accessorKey,
  );
  return column ? column.type : null;
});

const tableCompareModes = computed(() =>
  (currentDataType.value?.compareModes ?? []).map((compareMode: string) => ({
    value: compareMode,
    label: t(`dms.table.compare_mode.${compareMode}`),
  })),
);

const currentInputComponent = computed(() => {
  if (!currentDataType.value) return null;

  const component =
    currentDataType.value.filterComponents?.[filterForm.value.mode] ||
    currentDataType.value.filterComponents?.["default"];

  return component === "noInput" ? null : component;
});

const filterForm = ref<TableFilter>({
  accessorKey: "",
  mode: "",
  value: undefined,
});

const resetForm = () => {
  filterForm.value = {
    accessorKey: "",
    mode: "",
    value: undefined,
  };
};

const addFilter = () => {
  const shared = tableSharedData.value;
  const filtersValue = shared?.columnFiltersState.value;

  if (!shared || !filtersValue || !currentDataType.value) return;

  const value = unref(filterForm.value);

  if (
    currentInputComponent.value === null &&
    currentDataType.value.filterComponents?.[filterForm.value.mode] ===
      undefined
  ) {
    value.value = "";
  }

  shared.columnFiltersState.value = [
    ...filtersValue,
    { ...value, pinned: false },
  ];

  resetForm();
  emit("submit");
};

watch(
  () => filterForm.value.accessorKey,
  (newAccessor) => {
    if (!newAccessor) return;
    const modes = currentDataType.value?.compareModes ?? [];
    if (!modes.length || modes.includes(filterForm.value.mode)) return;
    const defaultMode = currentDataType.value?.defaultCompareMode;
    filterForm.value.mode =
      defaultMode && modes.includes(defaultMode)
        ? defaultMode
        : (modes[0] ?? "");
  },
);

const uiTableMenuFilterVariant = atomTheme("tableMenuFilter", theme);
const uiTableMenuFilter = computed(() => uiTableMenuFilterVariant());
</script>

<template>
  <div
    :class="uiTableMenuFilter.root()"
    v-bind="atomMarker({ tableMenuFilter: 'default' })"
  >
    <form :class="uiTableMenuFilter.form()" @submit.prevent="addFilter">
      <USelect
        id="filter-key"
        v-model="filterForm.accessorKey"
        :class="uiTableMenuFilter.input()"
        :placeholder="t('dms.table.filter_accessor')"
        :items="
          availableColumns.map((col) => ({
            value: col.value,
            label: col.label,
          })) as SelectItem[]
        "
      />

      <USelect
        id="filter-comparator"
        v-model="filterForm.mode"
        :class="uiTableMenuFilter.input()"
        :placeholder="t('dms.table.filter_comparator')"
        :items="tableCompareModes"
        :disabled="!filterForm.accessorKey"
      />

      <div :class="uiTableMenuFilter.formActions()">
        <UButton
          :label="t('dms.button.add')"
          :disabled="!filterForm.accessorKey"
          color="neutral"
          variant="outline"
          size="sm"
          type="submit"
          block
        />
        <UButton
          :disabled="!filterForm.accessorKey"
          icon="i-ph-trash"
          color="neutral"
          variant="outline"
          size="sm"
          type="reset"
          @click="resetForm"
        />
      </div>
    </form>
  </div>
</template>
