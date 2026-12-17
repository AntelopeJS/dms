<script setup lang="ts">
import type { Node, NodeMouseEvent, VueFlowStore } from "@vue-flow/core";
import {
  computed,
  markRaw,
  nextTick,
  onBeforeUnmount,
  provide,
  watch,
} from "vue";
import type { CanvasCamera } from "../../../components/flow-canvas/canvasCamera";
import type { CanvasTool } from "../../../components/flow-canvas/useCanvasTool";
import {
  FLOW_FIT_OPTIONS,
  useVueFlowCamera,
} from "../../../components/flow-canvas/useVueFlowCamera";
import {
  focusOf,
  isolatedTables,
  layOutTables,
  positionOf,
  relationEdges,
  RELATION_EDGE_TYPE,
  TABLE_NODE_TYPE,
} from "../../utils/mockupDiagram";
import type { ExplorerTable } from "../../utils/mockupSchema";
import { useSurfaceStyleRule } from "../../composables/block-preview/useDesignSurface";
import MockupDatabaseRelationEdge from "./MockupDatabaseRelationEdge.vue";
import MockupDatabaseTableNode, {
  TABLE_FOCUS,
} from "./MockupDatabaseTableNode.vue";

/**
 * The tables as an ERD: a node per table, laid out with the tables that
 * point at one left of the one they point at, and an arc per relation. A
 * click on a table opens it: it is lit in the primary colour, the tables a
 * relation links to it have their linking columns tinted, no table fades,
 * and the arcs attached to it turn primary and thicker while the rest fade.
 * A click on the canvas closes it, a double-click on a table opens it
 * and emits `inspect`, which asks for the panel that lists its columns and
 * rows, and the legend names the two icons that mark a column's role.
 * Isolating the table that is open, which the explorer's pill offers, removes
 * the tables apart from it from the canvas, the minimap and the arcs, until it
 * shows all the tables again. It reads the viewer's `tool`, so the Hand chosen
 * on another canvas pans here, and draws no toolbar of its own: it gives its
 * `camera` to the viewer's shared toolbar once its pane is ready and takes it
 * back when it unmounts. Its table nodes take the design's variables of the
 * canvas scheme from one rule it installs, whatever their number.
 */
const props = defineProps<{
  tables: ExplorerTable[];
  /** The viewer's tool, which the diagram reads. */
  tool: CanvasTool;
}>();

const emit = defineEmits<{
  /** A table was double-clicked: the panel that shows it should open. */
  inspect: [];
}>();

const table = defineModel<string | undefined>("table", { required: true });
/** The table whose neighbourhood alone the diagram draws. */
const isolated = defineModel<string | undefined>("isolated", {
  required: true,
});
/** The diagram's camera, set once its pane is ready and cleared when it unmounts. */
const camera = defineModel<CanvasCamera | undefined>("camera", {
  required: true,
});

const { t } = useI18n();

const NODE_TYPES = { [TABLE_NODE_TYPE]: MockupDatabaseTableNode };
useSurfaceStyleRule(
  "[data-dms-mockup-database-diagram] [data-dms-mockup-database-node]",
);
const EDGE_TYPES = {
  [RELATION_EDGE_TYPE]: markRaw(MockupDatabaseRelationEdge),
};

const shown = computed(() => isolatedTables(props.tables, isolated.value));

provide(
  TABLE_FOCUS,
  computed(() => focusOf(shown.value, table.value)),
);

const positions = computed(() => layOutTables(shown.value));
const nodes = computed(() =>
  shown.value.map((candidate): Node => ({
    id: candidate.name,
    type: TABLE_NODE_TYPE,
    position: positionOf(positions.value, candidate.name) ?? { x: 0, y: 0 },
    data: { table: candidate },
  })),
);
const edges = computed(() =>
  relationEdges(shown.value, positions.value, table.value),
);

let flow: VueFlowStore | undefined;
let isFitPending = false;

/** Fits every table on the canvas, never above 100%, so a small schema opens at its true size. */
function fit(): void {
  void flow?.fitView(FLOW_FIT_OPTIONS);
}

function onPaneReady(store: VueFlowStore): void {
  flow = store;
  camera.value = useVueFlowCamera(store);
  fit();
}

/** Fits once the nodes are measured: Vue Flow's fit skips the ones that are not, and a node that comes back is unmeasured until its next frame. */
function fitWhenMeasured(): void {
  if (!flow?.areNodesInitialized.value) return;
  isFitPending = false;
  fit();
}

watch(
  () => shown.value.map((candidate) => candidate.name).join("\n"),
  async () => {
    isFitPending = true;
    await nextTick();
    if (isFitPending) fitWhenMeasured();
  },
);

function onNodesInitialized(): void {
  if (isFitPending) fitWhenMeasured();
}

function open({ node }: NodeMouseEvent): void {
  table.value = node.id;
}

function inspect({ node }: NodeMouseEvent): void {
  table.value = node.id;
  emit("inspect");
}

onBeforeUnmount(() => {
  camera.value = undefined;
});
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
        :controls="false"
        :tool="tool"
        :nodes-connectable="false"
        :elements-selectable="false"
        @pane-ready="onPaneReady"
        @nodes-initialized="onNodesInitialized"
        @node-click="open"
        @node-double-click="inspect"
        @pane-click="table = undefined"
      >
        <template #bottom-left>
          <div
            class="border-default bg-elevated/90 text-muted text-2xs border-thin font-label flex gap-3 rounded-md px-2.5 py-1.5 font-medium"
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
