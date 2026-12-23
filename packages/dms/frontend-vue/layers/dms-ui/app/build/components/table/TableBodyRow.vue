<script setup lang="ts" generic="T extends Data">
import { FlexRender, type Row } from "@tanstack/vue-table";
import type { Slots } from "vue";
import type { Data } from "./Table.types";
import type { TableRowContext } from "./TableBody.types";

defineProps<{
  context: TableRowContext<T>;
  row: Row<T>;
}>();
defineSlots<Slots>();
</script>

<template>
  <tr
    :data-row-id="row.id"
    data-reorder-item
    :data-reorder-drop="context.reorderHandles.dropSide(row.index)"
    :data-reorder-dragging="
      context.reorderHandles.draggedIndex.value === row.index || undefined
    "
    :data-selected="row.getIsSelected()"
    :data-expanded="row.getIsExpanded()"
    :data-open="context.isOpenRow(row.original) || undefined"
    :aria-current="context.isOpenRow(row.original) || undefined"
    :data-presence="!!context.getRowPresence(row.original)"
    :title="
      context.getRowPresence(row.original)
        ? context.presenceTooltipText(context.getRowPresence(row.original)!)
        : undefined
    "
    :class="[
      context.uiTable.row({
        rowClickable: context.isRowClickable(row.original),
        presence: !!context.getRowPresence(row.original),
      }),
      { 'cursor-pointer': context.isSingleClickRow(row.original) },
    ]"
    @click="context.handleRowPointer($event, row.original)"
    @dblclick="context.handleRowPointer($event, row.original)"
    @mouseenter="context.handleRowHover(row)"
    @mouseleave="context.handleRowLeave"
    @dragover="context.reorderHandles.dragOver(row.index, $event)"
    @drop="context.reorderHandles.drop(row.index, $event)"
  >
    <td
      v-if="context.hasPresenceRail"
      :class="[
        'border-b-muted border-b-thin sticky left-0 z-30 p-0 in-[tr:last-child]:border-b-0',
        row.getIsSelected() && !context.getRowPresence(row.original)
          ? context.SELECTION_RAIL_BG
          : context.presenceRailBackground(row.original),
      ]"
      :style="{
        width: context.PRESENCE_RAIL_WIDTH_PX,
        minWidth: context.PRESENCE_RAIL_WIDTH_PX,
      }"
    />
    <td v-if="context.reorder" :class="context.uiTable.handleCell()">
      <UButton
        color="neutral"
        variant="ghost"
        v-bind="context.reorderHandles.handleFor(row.index)"
        :class="[context.uiTable.handle(), 'p-0 hover:bg-transparent']"
      >
        <UIcon name="i-ph-dots-six-vertical" />
      </UButton>
    </td>
    <td
      v-for="cell in row.getVisibleCells()"
      :key="cell.id"
      :data-pinned="cell.column.getIsPinned()"
      :class="
        context.uiTable.rowCell({
          pinned: context.getPinnedVariant(cell.column),
          rowClickable: context.isRowClickable(row.original),
          cellWrap: cell.column.columnDef.cellWrap,
        })
      "
      :style="{
        left: context.getPinnedLeftOffset(cell.column),
        right: context.getPinnedRightOffset(cell.column),
      }"
    >
      <div :class="context.uiTable.rowContainer()">
        <div :class="context.uiTable.rowInternal()">
          <slot :name="`${cell.column.id}-cell`" v-bind="cell.getContext()">
            <div
              :class="
                context.uiTable.rowSpan({
                  cellWrap: cell.column.columnDef.cellWrap,
                })
              "
              @mouseenter="context.syncClippedTitle"
            >
              <FlexRender
                :render="cell.column.columnDef.cell"
                :props="cell.getContext()"
              />
            </div>
          </slot>
        </div>
      </div>
    </td>
  </tr>
  <tr v-if="row.getIsExpanded()" :id="context.expandedRowDomId(row.id)">
    <td
      :colspan="row.getVisibleCells().length + context.leadingCellCount"
      :class="context.uiTable.expandedCell()"
    >
      <div :class="context.uiTable.expandedBody()">
        <slot name="expanded" :row="row" />
      </div>
    </td>
  </tr>
</template>

<style>
tr[data-reorder-dragging] > td {
  opacity: 0.4;
}
tr[data-reorder-drop="before"] > td {
  background-image: linear-gradient(var(--ui-primary), var(--ui-primary));
  background-position: top;
  background-repeat: no-repeat;
  background-size: 100% 2px;
}
tr[data-reorder-drop="after"] > td {
  background-image: linear-gradient(var(--ui-primary), var(--ui-primary));
  background-position: bottom;
  background-repeat: no-repeat;
  background-size: 100% 2px;
}
</style>
