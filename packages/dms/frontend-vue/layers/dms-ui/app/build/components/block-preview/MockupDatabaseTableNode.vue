<script lang="ts">
import type { InjectionKey, Ref } from "vue";

/** The name of the table the diagram has open, which the diagram provides to the nodes it draws. */
export const OPEN_TABLE: InjectionKey<Readonly<Ref<string | undefined>>> =
  Symbol("mockup-database-open-table");
</script>

<script setup lang="ts">
import { Handle, Position } from "@vue-flow/core";
import { computed, inject, ref } from "vue";
import { handleId, NODE_HANDLE } from "../../utils/mockupDiagram";
import {
  columnIcon,
  type ExplorerColumnRole,
  type ExplorerTable,
} from "../../utils/mockupSchema";

/**
 * A table of the diagram: its name and badges over a row per column, each
 * with its icon and type. The rows that take an edge carry its hidden
 * handles on both sides, as `column::side::kind`: a relation column the
 * source one, the key column the target one, and the node itself a target
 * for a table with no key.
 */
const props = defineProps<{ data: { table: ExplorerTable } }>();

defineOptions({ inheritAttrs: false });

const SIDES = ["left", "right"] as const;
const HANDLE_POSITIONS = {
  left: Position.Left,
  right: Position.Right,
} as const;

const ICON_CLASSES: Record<ExplorerColumnRole, string> = {
  key: "text-warning",
  relation: "text-primary",
  plain: "text-dimmed",
};

const openTable = inject(OPEN_TABLE, ref<string>());
const isOpen = computed(() => openTable.value === props.data.table.name);
const rows = computed(() =>
  props.data.table.columns.map((column) => ({
    column,
    icon: columnIcon(column),
    iconClass: ICON_CLASSES[column.role],
  })),
);
</script>

<template>
  <div
    class="mockup-database-node bg-default w-[232px] cursor-grab rounded-md border text-xs shadow-sm transition-[border-color,box-shadow]"
    :class="
      isOpen ? 'border-primary ring-primary/30 ring-2' : 'border-accented'
    "
    :data-dms-mockup-database-node="data.table.name"
    :data-open="isOpen || undefined"
  >
    <Handle
      v-for="side in SIDES"
      :id="handleId(NODE_HANDLE, side, 'target')"
      :key="side"
      type="target"
      :position="HANDLE_POSITIONS[side]"
    />
    <div
      class="border-default flex h-9 items-center gap-2 border-b pr-2.5 pl-3"
    >
      <UIcon name="i-ph-table" class="text-primary size-[15px] shrink-0" />
      <span
        class="text-highlighted truncate font-mono text-[12.5px] font-semibold"
      >
        {{ data.table.name }}
      </span>
      <span
        v-for="badge in data.table.badges"
        :key="badge"
        class="text-primary bg-primary/10 ml-auto shrink-0 rounded-sm px-1.5 py-0.5 text-[10px] font-medium"
      >
        {{ badge }}
      </span>
    </div>
    <ul class="py-1">
      <li
        v-for="row in rows"
        :key="row.column.name"
        class="relative flex h-6 items-center gap-1.5 pr-2.5 pl-3 font-mono"
        :class="row.column.role === 'relation' ? 'text-primary' : 'text-toned'"
      >
        <template v-if="row.column.role === 'relation'">
          <Handle
            v-for="side in SIDES"
            :id="handleId(row.column.name, side, 'source')"
            :key="side"
            type="source"
            :position="HANDLE_POSITIONS[side]"
          />
        </template>
        <template v-else-if="row.column.role === 'key'">
          <Handle
            v-for="side in SIDES"
            :id="handleId(row.column.name, side, 'target')"
            :key="side"
            type="target"
            :position="HANDLE_POSITIONS[side]"
          />
        </template>
        <UIcon
          :name="row.icon"
          class="size-3 shrink-0"
          :class="row.iconClass"
        />
        <span class="truncate">{{ row.column.name }}</span>
        <span
          class="text-dimmed ml-auto max-w-24 truncate pl-2 text-[10.5px]"
          :title="row.column.type"
        >
          {{ row.column.type }}
        </span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.mockup-database-node :deep(.vue-flow__handle) {
  opacity: 0;
  pointer-events: none;
}
</style>
