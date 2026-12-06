<script setup lang="ts">
import type { Node, NodeMouseEvent, VueFlowStore } from "@vue-flow/core";
import { computed, provide } from "vue";
import FlowCanvas from "../../../components/flow-canvas/FlowCanvas.vue";
import { FLOW_FIT_OPTIONS } from "../../../components/flow-canvas/useVueFlowCamera";
import {
  layOutTables,
  positionOf,
  relationEdges,
  RELATION_EDGE_TYPE,
  TABLE_NODE_TYPE,
} from "../../utils/mockupDiagram";
import type { ExplorerTable } from "../../utils/mockupSchema";
import MockupDatabaseRelationEdge from "./MockupDatabaseRelationEdge.vue";
import MockupDatabaseTableNode, {
  OPEN_TABLE,
} from "./MockupDatabaseTableNode.vue";

/**
 * The tables as an ERD: a node per table, laid out with the tables that
 * point at one left of the one they point at, and an arc per relation. A
 * click on a table opens it, a click on the canvas closes it, and the legend
 * names the two icons that mark a column's role.
 */
const props = defineProps<{ tables: ExplorerTable[] }>();

const table = defineModel<string | undefined>("table", { required: true });

const { t } = useI18n();

const NODE_TYPES = { [TABLE_NODE_TYPE]: MockupDatabaseTableNode };
const EDGE_TYPES = { [RELATION_EDGE_TYPE]: MockupDatabaseRelationEdge };

provide(OPEN_TABLE, table);

const positions = computed(() => layOutTables(props.tables));
const nodes = computed(() =>
  props.tables.map((candidate): Node => ({
    id: candidate.name,
    type: TABLE_NODE_TYPE,
    position: positionOf(positions.value, candidate.name) ?? { x: 0, y: 0 },
    data: { table: candidate },
  })),
);
const edges = computed(() => relationEdges(props.tables, positions.value));

/** Fits every table on the canvas, never above 100%, so a small schema opens at its true size. */
function fit({ fitView }: VueFlowStore): void {
  void fitView(FLOW_FIT_OPTIONS);
}

function open({ node }: NodeMouseEvent): void {
  table.value = node.id;
}
</script>

<template>
  <div class="relative min-h-0 flex-1" data-dms-mockup-database-diagram>
    <div class="absolute inset-0">
      <FlowCanvas
        :nodes="nodes"
        :edges="edges"
        :node-types="NODE_TYPES"
        :edge-types="EDGE_TYPES"
        :fit-view-on-init="false"
        :nodes-connectable="false"
        :elements-selectable="false"
        @pane-ready="fit"
        @node-click="open"
        @pane-click="table = undefined"
      >
        <template #bottom-left>
          <div
            class="border-default bg-elevated/90 text-muted flex gap-3 rounded-md border px-2.5 py-1.5 font-mono text-[11px] font-medium"
            data-dms-mockup-database-legend
          >
            <span class="inline-flex items-center gap-1.5">
              <UIcon name="i-ph-key" class="text-warning" />
              {{ t("dms.mockup.database_legend_key") }}
            </span>
            <span class="inline-flex items-center gap-1.5">
              <UIcon name="i-ph-arrow-right" class="text-primary" />
              {{ t("dms.mockup.database_legend_relation") }}
            </span>
          </div>
        </template>
      </FlowCanvas>
    </div>
  </div>
</template>
