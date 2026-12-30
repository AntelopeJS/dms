<script setup lang="ts" generic="T extends Data">
import type { Column } from "@tanstack/vue-table";
import { tv } from "../../utils/tv";

import type { Data } from "./TableRoot.vue";
import SortableList from "../sortable/SortableList.vue";
import { columnLabel } from "../../composables/table/types";
import { useTableSharedData } from "../../composables/table/useTableContext";
import { atomTheme } from "../../atoms/themeOverride";
import { atomMarker } from "../../atoms/marker";

const theme = tv({
  slots: {
    root: "divide-default divide-y-thin max-h-72 overflow-y-auto",

    list: "p-1.5",
    item: "text-default relative flex w-full cursor-default select-none items-center gap-1.5 py-1 pl-2 pr-1 text-sm",
    handler: "cursor-grab",
    checkbox: "text-sm grow",
    pinButton: "ms-auto",

    actions: "text-default px-1.5 py-1",
    actionButton: "justify-start",
  },
});

const tableSharedData = useTableSharedData<T>();

const { t } = useI18n();

const order = computed(
  () => tableSharedData.value?.columnOrderState.value || [],
);
const rawColumns = computed(
  () => tableSharedData.value?.table.getAllColumns() || [],
);

const columns = computed(() =>
  order.value.flatMap((id) => {
    const col = rawColumns.value.find((candidate) => candidate.id === id);
    const label = col && columnLabel(col);
    return label ? [{ label, id: col.id, column: col }] : [];
  }),
);
type ListedColumn = (typeof columns.value)[number];

function applyColumnOrder(ordered: ListedColumn[]) {
  if (!tableSharedData.value) return;
  tableSharedData.value.columnOrderState.value = ordered.map((col) => col.id);
}

const PIN_ICONS = {
  pinned: "i-ph-push-pin-fill",
  unpinned: "i-ph-push-pin",
} as const;

function togglePin(column: Column<T>) {
  column.pin(column.getIsPinned() ? false : "left");
}

function resetColumns() {
  if (!tableSharedData.value) return;

  tableSharedData.value.columnOrderState.value =
    tableSharedData.value.table.getAllColumns().map((col) => col.id) || [];
}

const uiTableMenuColumnVariant = atomTheme("tableMenuColumn", theme);
const uiTableMenuColumn = computed(() => uiTableMenuColumnVariant());
</script>

<template>
  <div
    :class="uiTableMenuColumn.root()"
    v-bind="atomMarker({ tableMenuColumn: 'default' })"
  >
    <SortableList
      :list="columns"
      :item-key="(column) => column.id"
      :class="uiTableMenuColumn.list()"
      handle="#column-handler"
      @update:list="applyColumnOrder"
    >
      <template #item="{ element: column }">
        <li :class="uiTableMenuColumn.item()">
          <UButton
            id="column-handler"
            icon="i-ph-dots-six-vertical"
            :ui="{ base: uiTableMenuColumn.handler() }"
            :aria-label="t('dms.table.organize_columns')"
            square
            color="neutral"
            variant="ghost"
            size="xs"
          />
          <UCheckbox
            :model-value="column.column.getIsVisible()"
            :ui="{ base: uiTableMenuColumn.checkbox() }"
            :label="column.label"
            @update:model-value="column.column.toggleVisibility(!!$event)"
          />
          <UButton
            v-if="column.column.getCanPin()"
            :icon="
              column.column.getIsPinned()
                ? PIN_ICONS.pinned
                : PIN_ICONS.unpinned
            "
            :aria-label="
              t(
                column.column.getIsPinned()
                  ? 'dms.table.unpin_column'
                  : 'dms.table.pin_column',
              )
            "
            :ui="{ base: uiTableMenuColumn.pinButton() }"
            color="neutral"
            variant="ghost"
            size="xs"
            square
            @click="togglePin(column.column)"
          />
        </li>
      </template>
    </SortableList>

    <div :class="uiTableMenuColumn.actions()">
      <UButton
        icon="i-ph-arrow-clockwise"
        :ui="{ base: uiTableMenuColumn.actionButton() }"
        :label="t('dms.table.reset_column_order')"
        color="neutral"
        variant="ghost"
        size="sm"
        block
        @click="resetColumns"
      />
    </div>
  </div>
</template>
