<script setup lang="ts">
import { computed } from "vue";
import SegmentedControl from "../../../components/segmented/SegmentedControl.vue";
import type { MockupDatabase } from "../../composables/block-preview/useMockupDatabase";
import type { ExplorerView } from "../../utils/mockupSchema";
import MockupDatabaseData from "./MockupDatabaseData.vue";
import MockupDatabaseDiagram from "./MockupDatabaseDiagram.vue";

/**
 * The DB explorer, over the canvas: the mockup's data model as an ERD and a
 * data browser, both drawn here under a Diagram/Data switch. It reads the
 * spec's entities. Above the data of an entity, a bar counts its rows and
 * links to the pages that use it.
 */
const props = defineProps<{ database: MockupDatabase }>();

const { t } = useI18n();
const { view, table } = props.database;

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
    <header
      class="border-default flex flex-wrap items-center gap-2 border-b px-3 py-2"
    >
      <UIcon name="i-ph-database" class="text-muted size-4 shrink-0" />
      <h2 class="text-highlighted text-sm font-semibold">
        {{ t("dms.mockup.database") }}
      </h2>
    </header>
    <div
      class="border-default flex items-center border-b px-3 py-1.5"
      data-dms-mockup-database-view
    >
      <SegmentedControl
        v-model="view"
        :items="viewItems"
        :aria-label="t('dms.mockup.database_view')"
      />
    </div>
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
      :tables="database.tables.value"
      :rows="database.rows.value"
    />
    <template v-else>
      <div
        v-if="database.entity.value"
        class="border-default bg-muted flex flex-wrap items-center gap-2 border-b px-3 py-1.5 text-xs"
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
  </section>
</template>
