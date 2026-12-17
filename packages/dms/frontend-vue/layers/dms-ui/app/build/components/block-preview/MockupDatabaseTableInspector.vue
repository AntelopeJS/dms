<script setup lang="ts">
import { computed, ref } from "vue";
import { isNumber } from "../../../../../dms-core/app/utils/type-check";
import type { JsonObject } from "../../utils/json";
import { cellText } from "../../utils/mockupRows";
import {
  columnIcon,
  type ExplorerColumnRole,
  type ExplorerTable,
} from "../../utils/mockupSchema";

/**
 * The DB explorer's right panel on its Diagram view. A sticky header names the
 * table that is selected; under it, a line that counts the table's columns and
 * rows and tabs that list the columns with their types, or the fixture rows in
 * a grid. With no table selected it says so.
 */
const props = defineProps<{
  /** The selected table, when one is. */
  table: ExplorerTable | undefined;
  /** The selected table's own fixture rows. */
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
  (props.table?.columns ?? []).map((column) => ({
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
    badge: columns.value.length,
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
    class="min-h-0 flex-1 overflow-y-auto"
    data-dms-mockup-database-inspector
  >
    <header
      v-if="table"
      class="border-default bg-default border-b-thin sticky top-0 z-10 space-y-1 px-3 py-2"
    >
      <h2
        class="text-highlighted truncate text-sm font-semibold"
        data-dms-mockup-inspector-title
      >
        {{ table.name }}
      </h2>
    </header>
    <DmsEmptyState
      v-if="!table"
      size="sm"
      icon="i-ph-table"
      :title="t('dms.mockup.database_inspector_empty_title')"
      :description="t('dms.mockup.database_inspector_empty_description')"
      data-dms-mockup-database-inspector-empty
    />
    <div v-else class="flex w-full min-w-0 flex-col gap-4 p-4">
      <div class="grid min-w-0 gap-3">
        <p
          class="text-muted text-sm tabular-nums"
          data-dms-mockup-database-drawer-facts
        >
          {{
            t("dms.mockup.database_rows", { count: rows.length }, rows.length)
          }}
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
              class="font-label"
              :data-dms-mockup-database-drawer-tab="item.value"
            >
              {{ item.badge }}
            </UBadge>
          </template>
        </UTabs>
      </div>

      <div
        v-if="tab === 'columns'"
        class="min-w-0 overflow-x-auto"
        data-dms-mockup-database-drawer-columns
      >
        <DmsGridTable class="text-sm">
          <template #thead>
            <tr>
              <th
                class="py-2 pr-3 font-sans text-xs tracking-normal normal-case"
                scope="col"
              >
                {{ t("dms.mockup.database_col_column") }}
              </th>
              <th
                class="py-2 pl-3 font-sans text-xs tracking-normal normal-case"
                scope="col"
              >
                {{ t("dms.mockup.database_col_type") }}
              </th>
            </tr>
          </template>
          <template #tbody>
            <tr
              v-for="row in columns"
              :key="row.column.name"
              :data-dms-mockup-database-drawer-column="row.column.name"
            >
              <td
                class="text-highlighted font-label py-2 pr-3 text-xs break-all"
              >
                {{ row.column.name }}
              </td>
              <td class="py-2 pl-3">
                <span
                  class="font-label inline-flex items-center gap-1.5 text-xs whitespace-nowrap"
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
          </template>
        </DmsGridTable>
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
        <DmsGridTable class="w-max min-w-full border-separate border-spacing-0">
          <template #thead>
            <tr>
              <th
                v-for="row in columns"
                :key="row.column.name"
                class="border-default bg-elevated border-b-thin px-2.5 py-1.5 font-medium tracking-normal whitespace-nowrap normal-case"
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
                    class="font-label text-xs"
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
          </template>
          <template #tbody>
            <tr
              v-for="(fixture, index) in rows"
              :key="index"
              data-dms-mockup-database-drawer-row
            >
              <td
                v-for="row in columns"
                :key="row.column.name"
                class="border-default border-b-thin max-w-60 truncate px-2.5 py-1 text-xs whitespace-nowrap tabular-nums"
                :class="[
                  CELL_CLASSES[row.column.role],
                  isNumber(fixture[row.column.name]) ? 'text-right' : '',
                ]"
              >
                <code>
                  <span
                    v-if="fixture[row.column.name] === null"
                    class="text-dimmed text-3xs border-thin rounded-sm border-dashed border-current px-1"
                  >
                    null
                  </span>
                  <template v-else>
                    {{ cellText(fixture[row.column.name]) }}
                  </template>
                </code>
              </td>
            </tr>
          </template>
        </DmsGridTable>
      </div>
    </div>
  </div>
</template>
