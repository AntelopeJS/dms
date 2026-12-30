<script setup lang="ts" generic="T extends Data">
import { atomTheme } from "../../atoms/themeOverride";
import { atomMarker } from "../../atoms/marker";
import { tv } from "../../utils/tv";
import type { Data } from "./TableRoot.vue";
import { useTableSharedData } from "../../composables/table/useTableContext";
import {
  MAX_PAGE_SIZE,
  MIN_PAGE_SIZE,
} from "../../composables/table/constants";

const theme = tv({
  slots: {
    root: "px-3 py-2",
  },
});

const tableSharedData = useTableSharedData<T>();

const pageSize = computed({
  get() {
    return tableSharedData.value?.paginationState.value.pageSize || 0;
  },
  set(value: string) {
    const parsedValue = Number.parseInt(value, 10);

    if (!tableSharedData.value || Number.isNaN(parsedValue)) {
      return;
    }

    tableSharedData.value.paginationState.value = {
      ...tableSharedData.value.paginationState.value,
      pageSize: parsedValue,
      pageIndex: 0,
    };
  },
});

const uiTableMenuPageVariant = atomTheme("tableMenuPage", theme);
const uiTableMenuPage = computed(() => uiTableMenuPageVariant());
</script>

<template>
  <div
    v-if="tableSharedData"
    :class="uiTableMenuPage.root()"
    v-bind="atomMarker({ tableMenuPage: 'default' })"
  >
    <UInputNumber
      v-model="pageSize"
      class="w-full"
      :max="MAX_PAGE_SIZE"
      :min="MIN_PAGE_SIZE"
    />
  </div>
</template>
