<script setup lang="ts">
import type { Node, NodeMouseEvent, VueFlowStore } from "@vue-flow/core";
import { computed, markRaw, onBeforeUnmount, provide, watch } from "vue";
import { FLOW_FIT_OPTIONS } from "../../../components/flow-canvas/useVueFlowCamera";
import {
  focusOf,
  layOutTables,
  positionOf,
  relationEdges,
  RELATION_EDGE_TYPE,
  TABLE_NODE_TYPE,
} from "../../utils/mockupDiagram";
import type { DrawerInstance } from "../../../composables/containers/types";
import type { JsonObject } from "../../utils/json";
import type { ExplorerTable } from "../../utils/mockupSchema";
import MockupDatabaseRelationEdge from "./MockupDatabaseRelationEdge.vue";
import MockupDatabaseTableDrawer from "./MockupDatabaseTableDrawer.vue";
import MockupDatabaseTableNode, {
  TABLE_FOCUS,
} from "./MockupDatabaseTableNode.vue";

/**
 * The tables as an ERD: a node per table, laid out with the tables that
 * point at one left of the one they point at, and an arc per relation. A
 * click on a table opens it: it is lit in the primary colour, the tables a
 * relation links to it stay lit with their linking columns tinted, the others
 * fade, and the arcs attached to it turn primary and thicker while the rest
 * fade. A click on the canvas closes it, a double-click on a table opens its
 * columns and rows in a drawer, and the legend names the two icons that mark
 * a column's role. The drawer closes with the diagram.
 */
const props = defineProps<{
  tables: ExplorerTable[];
  /** The fixture rows of each table, by table name. */
  rows: Record<string, JsonObject[]>;
}>();

const table = defineModel<string | undefined>("table", { required: true });

const { t } = useI18n();
const { open: openDrawer } = useDrawer();

const NODE_TYPES = { [TABLE_NODE_TYPE]: MockupDatabaseTableNode };
const EDGE_TYPES = {
  [RELATION_EDGE_TYPE]: markRaw(MockupDatabaseRelationEdge),
};

provide(
  TABLE_FOCUS,
  computed(() => focusOf(props.tables, table.value)),
);

const positions = computed(() => layOutTables(props.tables));
const nodes = computed(() =>
  props.tables.map((candidate): Node => ({
    id: candidate.name,
    type: TABLE_NODE_TYPE,
    position: positionOf(positions.value, candidate.name) ?? { x: 0, y: 0 },
    data: { table: candidate },
  })),
);
const edges = computed(() =>
  relationEdges(props.tables, positions.value, table.value),
);

/** Fits every table on the canvas, never above 100%, so a small schema opens at its true size. */
function fit({ fitView }: VueFlowStore): void {
  void fitView(FLOW_FIT_OPTIONS);
}

function open({ node }: NodeMouseEvent): void {
  table.value = node.id;
}

/** The drawer on screen, and the name of the table it shows. */
let inspected: { drawer: DrawerInstance; name: string } | undefined;

/** What the drawer draws of the table `name`; undefined once the tables no longer have it. */
function drawerContent(name: string) {
  const shown = props.tables.find((candidate) => candidate.name === name);
  if (!shown) return undefined;
  return {
    title: name,
    componentOptions: {
      table: shown,
      rows: Object.hasOwn(props.rows, name) ? (props.rows[name] ?? []) : [],
    },
    componentKey: name,
  };
}

/** Shows the table `name` in the drawer, opening it when none is, and closes it when the table is gone. */
function inspect(name: string): void {
  const content = drawerContent(name);
  if (!content) {
    inspected?.drawer.close();
    return;
  }
  if (inspected) {
    inspected.name = name;
    inspected.drawer.patch(content);
    return;
  }
  const drawer = openDrawer({
    direction: "right",
    icon: "i-ph-table",
    component: MockupDatabaseTableDrawer,
    ...content,
  });
  const current = { drawer, name };
  inspected = current;
  void drawer.result.finally(() => {
    if (inspected === current) inspected = undefined;
  });
}

watch([() => props.tables, () => props.rows], () => {
  if (inspected) inspect(inspected.name);
});

onBeforeUnmount(() => inspected?.drawer.close());
</script>

<template>
  <div class="relative min-h-0 flex-1" data-dms-mockup-database-diagram>
    <div class="absolute inset-0">
      <DmsFlowCanvas
        :nodes="nodes"
        :edges="edges"
        :node-types="NODE_TYPES"
        :edge-types="EDGE_TYPES"
        :fit-view-on-init="false"
        :nodes-connectable="false"
        :elements-selectable="false"
        @pane-ready="fit"
        @node-click="open"
        @node-double-click="({ node }: NodeMouseEvent) => inspect(node.id)"
        @pane-click="table = undefined"
      >
        <template #bottom-left>
          <div
            class="border-default bg-elevated/90 text-muted text-2xs flex gap-3 rounded-md border px-2.5 py-1.5 font-mono font-medium"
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
      </DmsFlowCanvas>
    </div>
  </div>
</template>
