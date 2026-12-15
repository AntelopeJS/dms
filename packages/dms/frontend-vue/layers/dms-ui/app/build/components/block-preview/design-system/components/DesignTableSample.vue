<script setup lang="ts">
import { computed } from "vue";
import { atomTheme } from "../../../../atoms/themeOverride";
import { theme } from "../../../table/tableComponentTheme";

/**
 * The table atom of the Design system tab: `DmsGridTable`, the grid a
 * TableView draws, in the table's own theme. `default` has translated column
 * headers, the total column sorted and the second row selected, `empty` the
 * empty body and `loading` the skeleton rows a first page shows.
 */
const props = defineProps<{ variant: string }>();
const { t } = useI18n();
const s = (key: string): string => t(`dms.mockup.design_system.sample_${key}`);

const ui = atomTheme("table", theme);
const classes = computed(() => ui({}));
const isSorted = (column: string): boolean =>
  props.variant === "default" && column === "total";

const COLUMNS = ["client", "status", "total"] as const;
const SKELETON_WIDTHS = ["w-2/3", "w-1/3", "w-1/2"] as const;
const rows = [
  { client: "Atelier Brun", tone: "success", total: "1 240 €" },
  { client: "Maison Lefèvre", tone: "warning", total: "2 015 €" },
  { client: "Studio Nord", tone: "success", total: "480 €" },
] as const;
const SELECTED_ROW = 1;
const SKELETON_ROWS = 3;
</script>

<template>
  <div class="w-full overflow-hidden" :class="classes.tableBase()">
    <DmsGridTable :class="classes.table()" :aria-label="s('table')">
      <template #thead>
        <tr>
          <th
            v-for="column in COLUMNS"
            :key="column"
            :class="classes.headCell()"
            :aria-sort="isSorted(column) ? 'descending' : undefined"
          >
            <div :class="classes.headCellInternal()">
              <span
                :class="
                  classes.sortButton({
                    sortActive: isSorted(column),
                  })
                "
              >
                <span :class="classes.headLabel()">
                  {{ s(`col_${column}`) }}
                </span>
                <UIcon
                  :name="
                    isSorted(column) ? 'i-ph-arrow-down' : 'i-ph-caret-up-down'
                  "
                  :class="
                    isSorted(column)
                      ? classes.columnActiveSortIcon()
                      : classes.sortIdleIcon()
                  "
                />
              </span>
            </div>
          </th>
        </tr>
      </template>
      <template #tbody>
        <template v-if="variant === 'loading'">
          <tr
            v-for="row in SKELETON_ROWS"
            :key="row"
            aria-hidden="true"
            :class="classes.skeletonRow()"
          >
            <td
              v-for="(width, index) in SKELETON_WIDTHS"
              :key="index"
              :class="classes.rowCell()"
            >
              <USkeleton :class="[classes.skeletonCell(), width]" />
            </td>
          </tr>
        </template>
        <tr v-else-if="variant === 'empty'">
          <td :colspan="COLUMNS.length" class="p-0">
            <div :class="classes.emptyBody()">
              <DmsEmptyState
                icon="i-ph-table"
                :title="s('table_empty_title')"
                :description="s('table_empty_description')"
              />
            </div>
          </td>
        </tr>
        <template v-else>
          <tr
            v-for="(row, index) in rows"
            :key="row.client"
            :class="classes.row()"
            :data-selected="index === SELECTED_ROW || undefined"
          >
            <td :class="classes.rowCell()">{{ row.client }}</td>
            <td :class="classes.rowCell()">
              <DmsStatusPill :tone="row.tone" :label="s(`row_${row.tone}`)" />
            </td>
            <td :class="classes.rowCell()">{{ row.total }}</td>
          </tr>
        </template>
      </template>
    </DmsGridTable>
  </div>
</template>
