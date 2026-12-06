<script setup lang="ts">
import { computed, ref } from "vue";
import { isNumber } from "../../../../../dms-core/app/utils/type-check";
import DmsEmptyState from "../../../components/empty-state/EmptyState.vue";
import DmsEyebrowLabel from "../../../components/section-header/EyebrowLabel.vue";
import type { JsonObject } from "../../utils/json";
import { cellText } from "../../utils/mockupRows";
import {
  columnIcon,
  type ExplorerColumnRole,
  type ExplorerTable,
} from "../../utils/mockupSchema";

/**
 * The body of the drawer a double-click on a table of the diagram opens: the
 * table's columns with their types, and its fixture rows in a grid, under a
 * line that counts both.
 */
const props = defineProps<{
  table: ExplorerTable;
  /** The table's own fixture rows. */
  rows: JsonObject[];
}>();

type DrawerTab = "columns" | "rows";

const { t } = useI18n();

const ICON_CLASSES: Record<ExplorerColumnRole, string> = {
  key: "text-warning",
  relation: "text-primary",
  plain: "text-dimmed",
};
const TYPE_CLASSES: Record<ExplorerColumnRole, string> = {
  key: "text-warning",
  relation: "text-primary",
  plain: "text-toned",
};
const CELL_CLASSES: Record<ExplorerColumnRole, string> = {
  key: "text-muted",
  relation: "text-primary",
  plain: "text-toned",
};

const tab = ref<DrawerTab>("columns");

const columns = computed(() =>
  props.table.columns.map((column) => ({
    column,
    icon: columnIcon(column),
    iconClass: ICON_CLASSES[column.role],
    typeClass: TYPE_CLASSES[column.role],
  })),
);
const tabs = computed(() => [
  {
    value: "columns" satisfies DrawerTab,
    label: t("dms.mockup.database_tab_columns"),
    badge: props.table.columns.length,
  },
  {
    value: "rows" satisfies DrawerTab,
    label: t("dms.mockup.database_tab_rows"),
    badge: props.rows.length,
  },
]);
</script>

<template>
  <div
    class="flex w-full min-w-0 flex-col gap-4"
    data-dms-mockup-database-drawer
  >
    <header class="grid min-w-0 gap-3">
      <DmsEyebrowLabel
        class="min-w-0 truncate"
        :label="t('dms.mockup.database_table_eyebrow')"
      />
      <p
        class="text-muted text-sm tabular-nums"
        data-dms-mockup-database-drawer-facts
      >
        {{ t("dms.mockup.database_rows", { count: rows.length }, rows.length) }}
        ·
        {{
          t(
            "dms.mockup.database_columns",
            { count: table.columns.length },
            table.columns.length,
          )
        }}
      </p>
      <UTabs
        v-model="tab"
        :items="tabs"
        :content="false"
        variant="link"
        size="sm"
        data-dms-mockup-database-drawer-tabs
      >
        <template #trailing="{ item }">
          <UBadge
            color="neutral"
            variant="subtle"
            size="sm"
            class="font-mono"
            :data-dms-mockup-database-drawer-tab="item.value"
          >
            {{ item.badge }}
          </UBadge>
        </template>
      </UTabs>
    </header>

    <div
      v-if="tab === 'columns'"
      class="min-w-0 overflow-x-auto"
      data-dms-mockup-database-drawer-columns
    >
      <table class="w-full text-sm">
        <thead>
          <tr class="border-default border-b text-left">
            <th class="text-dimmed py-2 pr-3 text-xs font-semibold" scope="col">
              {{ t("dms.mockup.database_col_column") }}
            </th>
            <th class="text-dimmed py-2 pl-3 text-xs font-semibold" scope="col">
              {{ t("dms.mockup.database_col_type") }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in columns"
            :key="row.column.name"
            class="border-default/60 border-b last:border-0"
            :data-dms-mockup-database-drawer-column="row.column.name"
          >
            <td
              class="text-highlighted py-2 pr-3 font-mono text-[12.5px] break-all"
            >
              {{ row.column.name }}
            </td>
            <td class="py-2 pl-3">
              <span
                class="inline-flex items-center gap-1.5 font-mono text-[11.5px] whitespace-nowrap"
                :class="row.typeClass"
              >
                <UIcon
                  :name="row.icon"
                  class="size-3.5 shrink-0"
                  :class="row.iconClass"
                />
                {{ row.column.type }}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <DmsEmptyState
      v-else-if="rows.length === 0"
      size="sm"
      icon="i-ph-rows"
      :title="t('dms.mockup.database_no_rows')"
      data-dms-mockup-database-drawer-empty
    />

    <div
      v-else
      class="min-w-0 overflow-x-auto"
      data-dms-mockup-database-drawer-rows
    >
      <table class="w-max min-w-full border-separate border-spacing-0">
        <thead>
          <tr>
            <th
              v-for="row in columns"
              :key="row.column.name"
              class="border-default bg-elevated border-b px-2.5 py-1.5 text-left font-medium whitespace-nowrap"
              scope="col"
            >
              <span class="flex items-center gap-1.5">
                <UIcon
                  :name="row.icon"
                  class="size-3 shrink-0"
                  :class="row.iconClass"
                  :title="row.column.type"
                />
                <span
                  class="font-mono text-xs"
                  :class="
                    row.column.role === 'relation'
                      ? 'text-primary'
                      : 'text-toned'
                  "
                >
                  {{ row.column.name }}
                </span>
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(fixture, index) in rows"
            :key="index"
            data-dms-mockup-database-drawer-row
          >
            <td
              v-for="row in columns"
              :key="row.column.name"
              class="border-default max-w-60 truncate border-b px-2.5 py-1 font-mono text-[12.5px] whitespace-nowrap tabular-nums"
              :class="[
                CELL_CLASSES[row.column.role],
                isNumber(fixture[row.column.name]) ? 'text-right' : '',
              ]"
            >
              <span
                v-if="fixture[row.column.name] === null"
                class="text-dimmed rounded-sm border border-dashed border-current px-1 text-[10px]"
              >
                null
              </span>
              <template v-else>
                {{ cellText(fixture[row.column.name]) }}
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
