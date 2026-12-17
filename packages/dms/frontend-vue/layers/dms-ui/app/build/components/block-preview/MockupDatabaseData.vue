<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { isNumber } from "../../../../../dms-core/app/utils/type-check";
import type { JsonObject } from "../../utils/json";
import {
  cellText,
  pageRows,
  ROWS_DEFAULT_SIZE,
  ROWS_PAGE_SIZES,
} from "../../utils/mockupRows";
import {
  columnIcon,
  type ExplorerColumn,
  type ExplorerColumnRole,
  type ExplorerTable,
} from "../../utils/mockupSchema";

/**
 * The data browser: a list of the tables, and the open one's rows in a grid
 * with a search, a sticky header, and a footer that pages them. A table of a
 * connected database has no rows to show, so its columns head an empty grid
 * that says why. The first table opens when none is.
 */
const props = defineProps<{
  tables: ExplorerTable[];
  /** The rows of each table, by table name; undefined when the source holds none, as a connected database's does not. */
  rows: Record<string, JsonObject[]> | undefined;
}>();

const table = defineModel<string | undefined>("table", { required: true });

const { t } = useI18n();

const TEXT_CLASSES: Record<ExplorerColumnRole, string> = {
  key: "text-muted",
  relation: "text-primary",
  plain: "text-toned",
};
const ICON_CLASSES: Record<ExplorerColumnRole, string> = {
  key: "text-warning",
  relation: "text-primary",
  plain: "text-dimmed",
};
const SIZE_ITEMS = ROWS_PAGE_SIZES.map((size) => ({
  label: String(size),
  value: size,
}));

watch(
  () => [props.tables, table.value] as const,
  ([tables, open]) => {
    if (!tables.some((candidate) => candidate.name === open)) {
      table.value = tables[0]?.name;
    }
  },
  { immediate: true },
);

const open = computed(() =>
  props.tables.find((candidate) => candidate.name === table.value),
);
const search = ref("");
const page = ref(1);
const size = ref<number>(ROWS_DEFAULT_SIZE);
watch([table, search, size], () => {
  page.value = 1;
});
watch(table, () => {
  search.value = "";
});

/** The open table's own rows; none when no table is open or the source holds none for it. */
const openRows = computed((): JsonObject[] => {
  const name = open.value?.name;
  if (name === undefined || !props.rows || !Object.hasOwn(props.rows, name)) {
    return [];
  }
  return props.rows[name] ?? [];
});

const shown = computed(() =>
  pageRows(openRows.value, {
    search: search.value,
    page: page.value,
    size: size.value,
  }),
);
const emptyKey = computed(() => {
  if (props.rows === undefined) return "dms.mockup.database_rows_hidden";
  return search.value.trim() === ""
    ? "dms.mockup.database_no_rows"
    : "dms.mockup.database_no_match";
});

function cellClass(column: ExplorerColumn): string {
  return TEXT_CLASSES[column.role];
}
</script>

<template>
  <div class="flex min-h-0 flex-1" data-dms-mockup-database-data>
    <nav
      class="border-default bg-default border-r-thin flex w-48 shrink-0 flex-col gap-0.5 overflow-y-auto p-2"
      :aria-label="t('dms.mockup.database_tables')"
    >
      <DmsRowButton
        v-for="candidate in tables"
        :key="candidate.name"
        :class="[
          'gap-2 rounded-md px-2 py-1.5 select-none',
          candidate.name === table
            ? 'bg-primary/10 text-primary hover:bg-primary/10'
            : 'text-toned',
        ]"
        :aria-current="candidate.name === table || undefined"
        :data-dms-mockup-database-table="candidate.name"
        @click="table = candidate.name"
      >
        <UIcon
          name="i-ph-table"
          class="size-3.5 shrink-0"
          :class="candidate.name === table ? 'text-primary' : 'text-dimmed'"
        />
        <span class="font-label min-w-0 flex-1 truncate text-xs">
          {{ candidate.name }}
        </span>
      </DmsRowButton>
    </nav>
    <section v-if="open" class="flex min-w-0 flex-1 flex-col">
      <div
        class="border-default border-b-thin flex flex-wrap items-center gap-2 px-3 py-2"
      >
        <div class="flex items-baseline gap-2">
          <span
            class="text-highlighted font-label text-sm font-semibold"
            data-dms-mockup-database-table-name
          >
            {{ open.name }}
          </span>
          <span class="text-dimmed font-label text-xs tabular-nums">
            {{
              t("dms.mockup.database_rows", { count: shown.total }, shown.total)
            }}
          </span>
        </div>
        <UInput
          v-model="search"
          icon="i-ph-magnifying-glass"
          size="sm"
          class="w-64"
          :placeholder="t('dms.mockup.database_search')"
          :aria-label="t('dms.mockup.database_search')"
          data-dms-mockup-database-search
        />
      </div>
      <div class="min-h-0 flex-1 overflow-auto">
        <DmsGridTable
          class="w-max min-w-full table-fixed border-separate border-spacing-0"
        >
          <template #thead>
            <tr>
              <th
                class="border-default bg-elevated border-r-thin border-b-thin sticky top-0 left-0 z-20 w-14"
                scope="col"
              />
              <th
                v-for="column in open.columns"
                :key="column.name"
                class="border-default bg-elevated border-r-thin border-b-thin sticky top-0 z-10 w-45 px-2.5 py-1.5 font-medium tracking-normal whitespace-nowrap normal-case"
                scope="col"
                :data-dms-mockup-database-column="column.name"
              >
                <span class="flex items-center gap-1.5">
                  <UIcon
                    :name="columnIcon(column)"
                    class="size-3 shrink-0"
                    :class="ICON_CLASSES[column.role]"
                    :title="column.type"
                  />
                  <span
                    class="font-label text-xs"
                    :class="
                      column.role === 'relation' ? 'text-primary' : 'text-toned'
                    "
                  >
                    {{ column.name }}
                  </span>
                </span>
              </th>
            </tr>
          </template>
          <template #tbody>
            <tr
              v-for="{ index, row } in shown.rows"
              :key="index"
              data-dms-mockup-database-row
            >
              <td
                class="border-default bg-elevated text-dimmed text-2xs border-r-thin border-b-thin font-label sticky left-0 z-0 px-1 py-1 text-right tabular-nums"
              >
                {{ index }}
              </td>
              <td
                v-for="column in open.columns"
                :key="column.name"
                class="border-default border-r-thin border-b-thin max-w-80 truncate px-2.5 py-1 text-xs whitespace-nowrap tabular-nums"
                :class="[
                  cellClass(column),
                  isNumber(row[column.name]) ? 'text-right' : '',
                ]"
              >
                <code>
                  <span
                    v-if="row[column.name] === null"
                    class="text-dimmed text-3xs border-thin rounded-sm border-dashed border-current px-1"
                  >
                    null
                  </span>
                  <template v-else>{{ cellText(row[column.name]) }}</template>
                </code>
              </td>
            </tr>
          </template>
        </DmsGridTable>
        <p
          v-if="shown.total === 0"
          class="text-muted px-3 py-8 text-center text-sm"
          role="status"
          data-dms-mockup-database-empty
        >
          {{ t(emptyKey) }}
        </p>
      </div>
      <footer
        class="border-default text-muted border-t-thin flex flex-wrap items-center gap-3 px-3 py-1.5 text-xs"
      >
        <span class="tabular-nums">
          {{
            t("dms.mockup.database_rows", { count: shown.total }, shown.total)
          }}
        </span>
        <span class="flex items-center gap-1.5">
          {{ t("dms.mockup.database_page_size") }}
          <USelect
            v-model="size"
            :items="SIZE_ITEMS"
            size="xs"
            class="w-20"
            data-dms-mockup-database-size
          />
        </span>
        <nav
          class="ml-auto flex items-center gap-1"
          :aria-label="t('dms.mockup.database_pagination')"
        >
          <span class="mr-2 tabular-nums" data-dms-mockup-database-range>
            {{ shown.from }}–{{ shown.to }}
          </span>
          <UButton
            icon="i-ph-caret-left"
            color="neutral"
            variant="ghost"
            size="xs"
            :disabled="shown.page <= 1"
            :aria-label="t('dms.mockup.database_previous_page')"
            data-dms-mockup-database-previous
            @click="page = shown.page - 1"
          />
          <span
            class="bg-primary/10 text-primary rounded-md px-2 py-1 text-xs font-medium tabular-nums"
            aria-current="page"
            data-dms-mockup-database-page-number
          >
            {{ shown.page }}
          </span>
          <UButton
            icon="i-ph-caret-right"
            color="neutral"
            variant="ghost"
            size="xs"
            :disabled="shown.page >= shown.pages"
            :aria-label="t('dms.mockup.database_next_page')"
            data-dms-mockup-database-next
            @click="page = shown.page + 1"
          />
        </nav>
      </footer>
    </section>
  </div>
</template>
