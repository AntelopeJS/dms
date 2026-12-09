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
import { FLOW_FIT_OPTIONS } from "../../../components/flow-canvas/useVueFlowCamera";
import {
  focusOf,
  isolatedTables,
  layOutTables,
  positionOf,
  relationEdges,
  RELATION_EDGE_TYPE,
  TABLE_NODE_TYPE,
} from "../../utils/mockupDiagram";
import type { DrawerInstance } from "../../../composables/containers/types";
import type { DesignScheme } from "../../utils/designSystem";
import type { JsonObject } from "../../utils/json";
import type { ExplorerTable } from "../../utils/mockupSchema";
import MockupDatabaseRelationEdge from "./MockupDatabaseRelationEdge.vue";
import MockupDatabaseTableDrawer from "./MockupDatabaseTableDrawer.vue";
import MockupShortcutTip from "./MockupShortcutTip.vue";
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
 * a column's role. A pill at the top names the table that is open, or the one
 * the diagram is isolated on: it offers to inspect the open table, as a
 * double-click does, and to isolate it, which removes the tables apart from it
 * from the canvas, the minimap and the arcs, until it shows all the tables
 * again. The toolbar holds the canvas scheme button, which writes the scheme
 * every mockup canvas shares. The drawer closes with the diagram.
 */
const props = defineProps<{
  tables: ExplorerTable[];
  /** The fixture rows of each table, by table name. */
  rows: Record<string, JsonObject[]>;
}>();

const table = defineModel<string | undefined>("table", { required: true });
/** The table whose neighbourhood alone the diagram draws. */
const isolated = defineModel<string | undefined>("isolated", {
  required: true,
});
const scheme = defineModel<DesignScheme>("scheme", { required: true });

const { t } = useI18n();
const { open: openDrawer } = useDrawer();

const NODE_TYPES = { [TABLE_NODE_TYPE]: MockupDatabaseTableNode };
const EDGE_TYPES = {
  [RELATION_EDGE_TYPE]: markRaw(MockupDatabaseRelationEdge),
};

const shown = computed(() => isolatedTables(props.tables, isolated.value));
const schemeLabel = computed(() =>
  t(
    scheme.value === "dark"
      ? "dms.mockup.canvas_to_light"
      : "dms.mockup.canvas_to_dark",
  ),
);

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

/** Isolates the open table, or shows every table again while one is isolated. */
function toggleIsolation(): void {
  isolated.value = isolated.value === undefined ? table.value : undefined;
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
        @pane-ready="onPaneReady"
        @nodes-initialized="onNodesInitialized"
        @node-click="open"
        @node-double-click="({ node }: NodeMouseEvent) => inspect(node.id)"
        @pane-click="table = undefined"
      >
        <template #top-center>
          <div
            v-if="table !== undefined || isolated !== undefined"
            class="border-default bg-elevated/90 text-default mt-12 flex items-center gap-1 rounded-md border py-1 pr-1 pl-3 text-sm shadow-sm"
            role="group"
            :aria-label="t('dms.mockup.database_selection')"
            data-dms-mockup-database-selection
          >
            <UIcon name="i-ph-table" class="text-primary size-4" />
            <span class="font-mono text-xs">{{ table ?? isolated }}</span>
            <span class="bg-accented mx-1 h-4 w-px" aria-hidden="true" />
            <UButton
              v-if="table !== undefined"
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-ph-sidebar-simple"
              :label="t('dms.mockup.database_inspect')"
              data-dms-mockup-database-inspect
              @click="inspect(table)"
            />
            <UButton
              size="xs"
              color="neutral"
              :variant="isolated === undefined ? 'ghost' : 'soft'"
              icon="i-ph-crosshair"
              :label="
                t(
                  isolated === undefined
                    ? 'dms.mockup.database_isolate'
                    : 'dms.mockup.database_show_all',
                )
              "
              :aria-pressed="isolated !== undefined"
              :data-dms-mockup-database-isolate="
                isolated === undefined ? 'off' : 'on'
              "
              @click="toggleIsolation"
            />
          </div>
        </template>
        <template #toolbar>
          <MockupShortcutTip :label="schemeLabel" shortcut="canvas_scheme">
            <UButton
              size="sm"
              color="neutral"
              :variant="scheme === 'dark' ? 'soft' : 'ghost'"
              :icon="scheme === 'dark' ? 'i-ph-moon' : 'i-ph-sun'"
              :aria-label="schemeLabel"
              :aria-pressed="scheme === 'dark'"
              :data-dms-canvas-scheme="scheme"
              @click="scheme = scheme === 'dark' ? 'light' : 'dark'"
            />
          </MockupShortcutTip>
        </template>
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
