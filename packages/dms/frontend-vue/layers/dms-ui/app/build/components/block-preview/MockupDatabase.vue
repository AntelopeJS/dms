<script setup lang="ts">
import { computed, toRef } from "vue";
import type { CanvasTool } from "../../../components/flow-canvas/useCanvasTool";
import {
  provideSurfaceBinding,
  surfaceBinding,
} from "../../composables/block-preview/useDesignSurface";
import type { MockupDatabase } from "../../composables/block-preview/useMockupDatabase";
import type { DesignScheme, DesignValues } from "../../utils/designSystem";
import type { ExplorerView } from "../../utils/mockupSchema";
import MockupDatabaseData from "./MockupDatabaseData.vue";
import MockupDatabaseDiagram from "./MockupDatabaseDiagram.vue";
import MockupSelectionPill from "./MockupSelectionPill.vue";

/**
 * The DB explorer, over the canvas: the mockup's data model as an ERD and a
 * data browser, both drawn here under a Diagram/Data switch. It reads the
 * spec's entities. Above the data of an entity, a bar counts its rows and
 * links to the pages that use it. The explorer, its chrome and the Data view
 * follow the user's own light or dark preference; the canvas scheme the
 * mockup's other canvases share, with the design system's `values` for it,
 * draws only the table nodes of the diagram, which bind it. The diagram reads
 * the viewer's `tool` and gives its camera to the shared toolbar. Under the
 * strip, the diagram or the data sit in a box that positions the selection
 * pill, so it hangs from the strip's bottom edge as the page pill does from
 * the top bar. Inspect, from the selection pill or a double-click on a table,
 * is `inspect`: the table's columns and rows live in the editor's right
 * panel.
 */
const props = defineProps<{
  database: MockupDatabase;
  /** The design system's values for each scheme, which the table nodes apply. */
  values: DesignValues | undefined;
  /** The canvas scheme the table nodes are drawn in. */
  scheme: DesignScheme;
  /** The viewer's tool, which the diagram reads. */
  tool: CanvasTool;
}>();

const { t } = useI18n();
const { view, table, isolated, camera } = props.database;
provideSurfaceBinding(
  surfaceBinding(
    toRef(() => props.scheme),
    toRef(() => props.values),
  ),
);
const emit = defineEmits<{
  /** The selected table should be shown: the pill's Inspect, or a double-click on a table. */
  inspect: [];
}>();

/** Isolates the open table, or shows every table again while one is isolated. */
function toggleIsolation(): void {
  isolated.value = isolated.value === undefined ? table.value : undefined;
}

const viewItems = computed(() => [
  {
    label: t("dms.mockup.database_view_diagram"),
    value: "diagram" satisfies ExplorerView,
    icon: "i-ph-graph",
  },
  {
    label: t("dms.mockup.database_view_data"),
    value: "data" satisfies ExplorerView,
    icon: "i-ph-rows",
  },
]);
</script>

<template>
  <section
    class="bg-default flex min-h-0 flex-col"
    :aria-label="t('dms.mockup.database')"
    data-dms-mockup-database
  >
    <div
      class="border-default border-b-thin flex items-center px-3 py-1.5"
      data-dms-mockup-database-view
    >
      <DmsSegmentedControl
        v-model="view"
        :items="viewItems"
        :aria-label="t('dms.mockup.database_view')"
      />
    </div>
    <div
      class="relative flex min-h-0 flex-1 flex-col"
      data-dms-mockup-database-stage
    >
      <MockupSelectionPill
        v-if="
          view === 'diagram' && (table !== undefined || isolated !== undefined)
        "
        tab="database"
        icon="i-ph-table"
        :title="table ?? isolated ?? ''"
        :is-isolated="isolated !== undefined"
        :has-action="table !== undefined"
        @action="emit('inspect')"
        @isolate="toggleIsolation"
      />
      <p
        v-if="database.tables.value.length === 0"
        class="text-muted flex-1 p-6 text-center text-sm"
        role="status"
        data-dms-mockup-database-empty-schema
      >
        {{ t("dms.mockup.database_no_tables") }}
      </p>
      <MockupDatabaseDiagram
        v-else-if="view === 'diagram'"
        v-model:table="table"
        v-model:isolated="isolated"
        v-model:camera="camera"
        :tables="database.tables.value"
        :tool="tool"
        @inspect="emit('inspect')"
      />
      <template v-else>
        <div
          v-if="database.entity.value"
          class="border-default bg-muted border-b-thin flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs"
          data-dms-mockup-database-bar
        >
          <span class="text-default font-medium" data-dms-mockup-database-rows>
            {{
              t(
                "dms.mockup.database_rows",
                { count: database.entity.value.rows.length },
                database.entity.value.rows.length,
              )
            }}
          </span>
          <template v-if="database.usedBy.value.length">
            <span class="text-dimmed">
              {{ t("dms.mockup.database_used_by") }}
            </span>
            <UButton
              v-for="page in database.usedBy.value"
              :key="page.id"
              size="xs"
              color="neutral"
              variant="outline"
              :data-dms-mockup-database-page="page.id"
              @click="database.openPage(page.id)"
            >
              {{ page.title }}
            </UButton>
          </template>
        </div>
        <MockupDatabaseData
          v-model:table="table"
          :tables="database.tables.value"
          :rows="database.rows.value"
        />
      </template>
    </div>
  </section>
</template>
