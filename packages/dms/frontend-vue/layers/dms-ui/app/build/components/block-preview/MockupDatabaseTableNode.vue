<script lang="ts">
import type { InjectionKey, Ref } from "vue";

/** How each table stands to the one the diagram has open, by table name, which the diagram provides to the nodes it draws. */
export const TABLE_FOCUS: InjectionKey<
  Readonly<Ref<ReadonlyMap<string, TableFocus>>>
> = Symbol("mockup-database-table-focus");
</script>

<script setup lang="ts">
import { Handle, Position } from "@vue-flow/core";
import { computed, inject, ref } from "vue";
import { injectDesignSurface } from "../../composables/block-preview/useDesignSurface";
import {
  handleId,
  NODE_HANDLE,
  type TableFocus,
} from "../../utils/mockupDiagram";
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
 * for a table with no key. Open, the table is ringed in the primary colour;
 * linked to the open one, the columns that carry the relation are tinted; no
 * table fades. The box is drawn in the canvas
 * scheme of the surface it sits under, whatever the preference around it: it
 * carries the scheme's class, and the diagram's one rule gives it the
 * scheme's variables. Its paint is contained, so the browser skips a table out
 * of view whole.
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

const surface = injectDesignSurface();
const focuses = inject(
  TABLE_FOCUS,
  ref<ReadonlyMap<string, TableFocus>>(new Map()),
);
const focus = computed(() => focuses.value.get(props.data.table.name));
const isOpen = computed(() => focus.value?.state === "open");
const rows = computed(() => {
  const lit = focus.value?.columns;
  return props.data.table.columns.map((column) => ({
    column,
    icon: columnIcon(column),
    iconClass: ICON_CLASSES[column.role],
    linked: lit?.has(column.name) === true,
  }));
});
</script>

<template>
  <div
    class="mockup-database-node bg-default border-thin w-58 cursor-grab rounded-md text-xs shadow-sm transition-[border-color,box-shadow] contain-paint"
    :class="[
      isOpen
        ? 'border-primary shadow-halo-sm ring-primary/30 ring-2'
        : 'border-accented',
      surface.binding.value.class,
    ]"
    :data-dms-mockup-database-node="data.table.name"
    :data-open="isOpen || undefined"
    :data-focus="focus?.state"
  >
    <Handle
      v-for="side in SIDES"
      :id="handleId(NODE_HANDLE, side, 'target')"
      :key="side"
      type="target"
      :position="HANDLE_POSITIONS[side]"
    />
    <div
      class="border-default border-b-thin flex h-9 items-center gap-2 pr-2.5 pl-3"
    >
      <UIcon name="i-ph-table" class="text-primary size-3.75 shrink-0" />
      <span class="text-highlighted font-label truncate text-xs font-semibold">
        {{ data.table.name }}
      </span>
      <span
        v-for="badge in data.table.badges"
        :key="badge"
        class="text-primary bg-primary/10 text-3xs ml-auto shrink-0 rounded-sm px-1.5 py-0.5 font-medium"
      >
        {{ badge }}
      </span>
    </div>
    <ul class="py-1">
      <li
        v-for="row in rows"
        :key="row.column.name"
        class="font-label relative flex h-6 items-center gap-1.5 pr-2.5 pl-3"
        :class="[
          row.column.role === 'relation' ? 'text-primary' : 'text-toned',
          { 'bg-primary/10': row.linked },
        ]"
        :data-linked="row.linked || undefined"
      >
        <template v-if="row.column.to !== undefined">
          <Handle
            v-for="side in SIDES"
            :id="handleId(row.column.name, side, 'source')"
            :key="side"
            type="source"
            :position="HANDLE_POSITIONS[side]"
          />
        </template>
        <template v-if="row.column.role === 'key'">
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
          class="text-dimmed text-2xs ml-auto max-w-24 truncate pl-2"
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
  visibility: hidden;
}
</style>
