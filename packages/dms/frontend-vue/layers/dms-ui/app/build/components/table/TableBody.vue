<script setup lang="ts" generic="T extends Data">
import { h, onBeforeUpdate, useSlots, type Slot } from "vue";
import type { Row } from "@tanstack/vue-table";
import ULink from "@nuxt/ui/components/Link.vue";
import { normalizeActionConfig } from "#dms-core/app/utils/row-action-rule-evaluator";
import TableBodyRow from "./TableBodyRow.vue";
import TableEmpty from "./TableEmpty.vue";
import type { Data } from "./Table.types";
import type { TableBodyContext } from "./TableBody.types";
const props = defineProps<{ context: TableBodyContext<T> }>();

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
  <template v-if="context.table.getRowModel().rows?.length">
    <template
      v-for="{ kind, id, row, key, header } in context.bodyEntries"
      :key="id"
    >
      <tr v-if="kind === 'group' && context.grouping">
        <td
          :colspan="row.getVisibleCells().length + context.row.leadingCellCount"
          :class="context.uiTable.groupCell()"
        >
          <div :class="context.uiTable.groupHeader()">
            <component
              :is="context.grouping.collapsible ? ULink : 'span'"
              v-bind="context.grouping.collapsible ? { raw: true } : {}"
              :aria-expanded="
                context.grouping.collapsible
                  ? !context.collapsedGroups.includes(key!)
                  : undefined
              "
              :class="context.uiTable.groupToggle()"
              @click="context.grouping.collapsible && context.toggleGroup(key!)"
            >
              <UIcon
                v-if="context.grouping.collapsible"
                :name="
                  context.collapsedGroups.includes(key!)
                    ? 'i-ph-caret-right'
                    : 'i-ph-caret-down'
                "
                class="size-3"
              />
              <component :is="header" />
            </component>
            <span
              v-if="context.grouping.countOf?.(key!) !== undefined"
              :class="context.uiTable.groupCount()"
            >
              {{ context.grouping.countOf(key!) }}
            </span>
          </div>
        </td>
      </tr>
      <component :is="drawRow(row)" v-else />
    </template>
  </template>
  <!-- First load: skeleton rows keep the column rhythm instead of
                flashing the empty state. -->
  <template v-else-if="context.isFirstPageLoading">
    <tr
      v-for="rowIndex in context.skeletonRowCount"
      :key="`skeleton-${rowIndex}`"
      aria-hidden="true"
      :class="context.uiTable.skeletonRow()"
      :style="{ opacity: context.skeletonRowOpacity(rowIndex) }"
    >
      <td
        v-if="context.row.hasPresenceRail"
        class="border-b-muted border-b-thin p-0 in-[tr:last-child]:border-b-0"
      />
      <td v-if="context.row.reorder" :class="context.uiTable.handleCell()" />
      <td
        v-for="(column, columnIndex) in context.table.getVisibleLeafColumns()"
        :key="column.id"
        :class="context.uiTable.rowCell()"
      >
        <USkeleton
          v-if="column.columnDef.meta"
          :aria-label="context.t('dms.a11y.loading')"
          :class="context.uiTable.skeletonCell()"
          :style="{ width: context.skeletonWidth(rowIndex, columnIndex) }"
        />
      </td>
    </tr>
  </template>
  <tr v-else>
    <td
      :colspan="
        context.table.getVisibleLeafColumns().length +
        context.row.leadingCellCount
      "
      class="p-0"
    >
      <div :class="context.uiTable.emptyBody()">
        <TableEmpty
          :can-add-row="
            normalizeActionConfig(context.rowActions?.add).isEnabled
          "
          :load-error="context.loadError"
          :archived="context.isShowingArchived"
          :empty-states="context.emptyStates"
        />
      </div>
    </td>
  </tr>
</template>
