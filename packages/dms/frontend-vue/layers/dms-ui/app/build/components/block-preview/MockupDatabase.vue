<script setup lang="ts">
import { computed } from "vue";
import type {
  MockupDatabase,
  MockupDatabaseTab,
} from "../../composables/block-preview/useMockupDatabase";
import {
  SCHEMA_EXPLORER_COMPONENT,
  SCHEMA_EXPLORER_PACKAGE,
} from "../../utils/mockupSchema";
import MockupShortcutTip from "./MockupShortcutTip.vue";

/**
 * The DB explorer, over the canvas: the mockup's data model as an ERD and a
 * data browser, drawn by `dms-database`'s schema explorer when that module is
 * installed, and as the spec's entities in JSON. The explorer reads the
 * spec's entities, or the database the spec's connection introspects; a
 * toggle picks one when the mockup has both. Above the data of a spec entity,
 * a bar counts its rows and links to the pages that use it. Without the
 * module, the diagram and the data say which package draws them, and the JSON
 * stays.
 */
const props = defineProps<{ database: MockupDatabase }>();

const TAB_ICONS: Record<MockupDatabaseTab, string> = {
  diagram: "i-ph-graph",
  data: "i-ph-table",
  json: "i-ph-brackets-curly",
};

const { t } = useI18n();
const { source, tab, view, table } = props.database;
const explorer = computed(() => resolveDmsComponent(SCHEMA_EXPLORER_COMPONENT));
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
      <div class="flex gap-0.5" role="group">
        <UButton
          v-for="id in database.tabs.value"
          :key="id"
          size="sm"
          color="neutral"
          :variant="id === tab ? 'soft' : 'ghost'"
          :icon="TAB_ICONS[id]"
          :aria-pressed="id === tab"
          :data-dms-mockup-database-tab="id"
          @click="tab = id"
        >
          {{ t(`dms.mockup.database_tab_${id}`) }}
        </UButton>
      </div>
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
      v-if="tab === 'json'"
      class="bg-muted text-default m-3 min-h-0 flex-1 overflow-auto rounded-md p-3 font-mono text-xs"
      data-dms-mockup-database-json
      >{{ database.json.value }}</pre>
    <template v-else-if="explorer">
      <div
        v-if="database.entity.value && tab === 'data'"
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
      <div class="flex min-h-0 flex-1 flex-col overflow-auto">
        <component
          :is="explorer"
          v-model:view="view"
          v-model:table="table"
          :hide-view-switch="true"
          :source="database.explorerSource.value"
          data-dms-mockup-database-explorer
        />
      </div>
    </template>
    <div
      v-else
      class="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center"
      role="status"
      data-dms-mockup-database-missing
    >
      <UIcon name="i-ph-plugs" class="text-muted size-6" />
      <p class="text-highlighted text-sm font-semibold">
        {{ t("dms.mockup.database_missing_title") }}
      </p>
      <p class="text-muted max-w-md text-sm">
        {{
          t("dms.mockup.database_missing", { package: SCHEMA_EXPLORER_PACKAGE })
        }}
      </p>
    </div>
  </section>
</template>
