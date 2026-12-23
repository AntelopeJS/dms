<script setup lang="ts" generic="T extends Data">
import { computed, h, onBeforeUpdate, useSlots, type Slot } from "vue";
import type { Row } from "@tanstack/vue-table";
import ULink from "@nuxt/ui/components/Link.vue";
import { normalizeActionConfig } from "#dms-core/app/utils/row-action-rule-evaluator";
import TableBodyRow from "./TableBodyRow.vue";
import TableEmpty from "./TableEmpty.vue";
import type { Data } from "./Table.types";
import type { TableBodyContext } from "./TableBody.types";
const props = defineProps<{ context: TableBodyContext<T> }>();
const t = computed(() => props.context.t);
const uiTable = computed(() => props.context.uiTable);
const table = computed(() => props.context.table);
const bodyEntries = computed(() => props.context.bodyEntries);
const leadingCellCount = computed(() => props.context.row.leadingCellCount);
const collapsedGroups = computed(() => props.context.collapsedGroups);
const toggleGroup = computed(() => props.context.toggleGroup);
const hasPresenceRail = computed(() => props.context.row.hasPresenceRail);
const isFirstPageLoading = computed(() => props.context.isFirstPageLoading);
const skeletonRowCount = computed(() => props.context.skeletonRowCount);
const skeletonRowOpacity = computed(() => props.context.skeletonRowOpacity);
const skeletonWidth = computed(() => props.context.skeletonWidth);
const isShowingArchived = computed(() => props.context.isShowingArchived);
const grouping = computed(() => props.context.grouping);
const reorder = computed(() => props.context.row.reorder);
const rowActions = computed(() => props.context.rowActions);
const loadError = computed(() => props.context.loadError);
const emptyStates = computed(() => props.context.emptyStates);

const slots = useSlots();
const ROW_SLOT = /-cell$|^expanded$/;
let rowSlotNames = "";
let rowSlots: Record<string, Slot | boolean> = {};

/**
 * Gives the rows slots that never change and call the table's current ones,
 * `$stable` for Vue while their names stay the same: a row then draws again
 * when its Row or a state it read changes, not each time the body does. The
 * server draws once, and takes the table's own slots: a slot compiled for it
 * writes to a buffer, which Vue drops for any other function.
 */
function refreshRowSlots(): void {
  const names = Object.keys(slots).filter((name) => ROW_SLOT.test(name));
  const isUnchanged = names.join() === rowSlotNames;
  rowSlotNames = names.join();
  rowSlots = isUnchanged
    ? { ...rowSlots, $stable: true }
    : Object.fromEntries(
        names.map((name): [string, Slot] => [
          name,
          (...cell) => slots[name]?.(...cell) ?? [],
        ]),
      );
}
refreshRowSlots();
onBeforeUpdate(refreshRowSlots);

const drawRow = (row: Row<T>) =>
  h(
    TableBodyRow<T>,
    { context: props.context.row, row },
    import.meta.env.SSR ? slots : rowSlots,
  );
</script>

<template>
  <template v-if="table.getRowModel().rows?.length">
    <template v-for="{ kind, id, row, key, header } in bodyEntries" :key="id">
      <tr v-if="kind === 'group' && grouping">
        <td
          :colspan="row.getVisibleCells().length + leadingCellCount"
          :class="uiTable.groupCell()"
        >
          <div :class="uiTable.groupHeader()">
            <component
              :is="grouping.collapsible ? ULink : 'span'"
              v-bind="grouping.collapsible ? { raw: true } : {}"
              :aria-expanded="
                grouping.collapsible
                  ? !collapsedGroups.includes(key!)
                  : undefined
              "
              :class="uiTable.groupToggle()"
              @click="grouping.collapsible && toggleGroup(key!)"
            >
              <UIcon
                v-if="grouping.collapsible"
                :name="
                  collapsedGroups.includes(key!)
                    ? 'i-ph-caret-right'
                    : 'i-ph-caret-down'
                "
                class="size-3"
              />
              <component :is="header" />
            </component>
            <span
              v-if="grouping.countOf?.(key!) !== undefined"
              :class="uiTable.groupCount()"
            >
              {{ grouping.countOf(key!) }}
            </span>
          </div>
        </td>
      </tr>
      <component :is="drawRow(row)" v-else />
    </template>
  </template>
  <!-- First load: skeleton rows keep the column rhythm instead of
                flashing the empty state. -->
  <template v-else-if="isFirstPageLoading">
    <tr
      v-for="rowIndex in skeletonRowCount"
      :key="`skeleton-${rowIndex}`"
      aria-hidden="true"
      :class="uiTable.skeletonRow()"
      :style="{ opacity: skeletonRowOpacity(rowIndex) }"
    >
      <td
        v-if="hasPresenceRail"
        class="border-b-muted border-b-thin p-0 in-[tr:last-child]:border-b-0"
      />
      <td v-if="reorder" :class="uiTable.handleCell()" />
      <td
        v-for="(column, columnIndex) in table.getVisibleLeafColumns()"
        :key="column.id"
        :class="uiTable.rowCell()"
      >
        <USkeleton
          v-if="column.columnDef.meta"
          :aria-label="t('dms.a11y.loading')"
          :class="uiTable.skeletonCell()"
          :style="{ width: skeletonWidth(rowIndex, columnIndex) }"
        />
      </td>
    </tr>
  </template>
  <tr v-else>
    <td
      :colspan="table.getVisibleLeafColumns().length + leadingCellCount"
      class="p-0"
    >
      <div :class="uiTable.emptyBody()">
        <TableEmpty
          :can-add-row="normalizeActionConfig(rowActions?.add).isEnabled"
          :load-error="loadError"
          :archived="isShowingArchived"
          :empty-states="emptyStates"
        />
      </div>
    </td>
  </tr>
</template>
