<script setup lang="ts">
import { computed } from "vue";
import SegmentedControl from "../../../components/segmented/SegmentedControl.vue";
import type { MockupDatabase } from "../../composables/block-preview/useMockupDatabase";
import type { ExplorerView } from "../../utils/mockupSchema";
import MockupDatabaseData from "./MockupDatabaseData.vue";
import MockupDatabaseDiagram from "./MockupDatabaseDiagram.vue";
import MockupShortcutTip from "./MockupShortcutTip.vue";

/**
 * The DB explorer, over the canvas: the mockup's data model as an ERD and a
 * data browser, both drawn here under a Diagram/Data switch, and as the
 * spec's entities in JSON. The explorer reads the spec's entities, or the
 * database the spec's connection introspects; a toggle picks one when the
 * mockup has both. A connected database is read on opening, so the explorer
 * says so while it reads and offers a retry when it fails. Above the data of
 * a spec entity, a bar counts its rows and links to the pages that use it.
 */
const props = defineProps<{ database: MockupDatabase }>();

const { t } = useI18n();
const { source, view, table, isJsonShown } = props.database;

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
      <UButton
        v-if="database.hasJson.value"
        size="sm"
        color="neutral"
        :variant="isJsonShown ? 'soft' : 'ghost'"
        icon="i-ph-brackets-curly"
        :aria-pressed="isJsonShown"
        data-dms-mockup-database-json-toggle
        @click="isJsonShown = !isJsonShown"
      >
        {{ t("dms.mockup.database_tab_json") }}
      </UButton>
      <div class="ms-auto flex items-center gap-2">
        <div
          v-if="database.sources.value.length > 1"
          class="border-default flex gap-0.5 rounded-md border p-0.5"
          role="group"
          :aria-label="t('dms.mockup.database_source')"
        >
          <UButton
            v-for="id in database.sources.value"
            :key="id"
            size="xs"
            color="neutral"
            :variant="id === source ? 'soft' : 'ghost'"
            :aria-pressed="id === source"
            :data-dms-mockup-database-source="id"
            @click="source = id"
          >
            {{ t(`dms.mockup.database_source_${id}`) }}
          </UButton>
        </div>
        <MockupShortcutTip
          :label="t('dms.mockup.database_close')"
          shortcut="close_database"
        >
          <UButton
            size="sm"
            color="neutral"
            variant="ghost"
            icon="i-ph-x"
            :aria-label="t('dms.mockup.database_close')"
            data-dms-mockup-database-close
            @click="database.close()"
          />
        </MockupShortcutTip>
      </div>
    </header>
    <pre
      v-if="isJsonShown"
      class="bg-muted text-default m-3 min-h-0 flex-1 overflow-auto rounded-md p-3 font-mono text-xs"
      data-dms-mockup-database-json
      >{{ database.json.value }}</pre>
    <template v-else>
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
      <div
        v-if="database.isLoading.value"
        class="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center"
        role="status"
        data-dms-mockup-database-loading
      >
        <UIcon
          name="i-ph-circle-notch"
          class="text-muted size-6 animate-spin motion-reduce:animate-none"
        />
        <p class="text-muted text-sm">{{ t("dms.mockup.database_loading") }}</p>
      </div>
      <div
        v-else-if="database.hasFailed.value"
        class="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center"
        role="alert"
        data-dms-mockup-database-failed
      >
        <UIcon name="i-ph-warning" class="text-error size-6" />
        <p class="text-highlighted text-sm font-semibold">
          {{ t("dms.mockup.database_failed_title") }}
        </p>
        <p class="text-muted max-w-md text-sm">
          {{ t("dms.mockup.database_failed") }}
        </p>
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-ph-arrows-clockwise"
          data-dms-mockup-database-retry
          @click="database.retry()"
        >
          {{ t("dms.mockup.database_retry") }}
        </UButton>
      </div>
      <p
        v-else-if="database.tables.value.length === 0"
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
    </template>
  </section>
</template>
