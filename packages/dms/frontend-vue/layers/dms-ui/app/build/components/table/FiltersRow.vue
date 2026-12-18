<script setup lang="ts" generic="T extends Data">
import { atomTheme } from "../../atoms/themeOverride";
import { atomMarker } from "../../atoms/marker";
import { EYEBROW_CLASS } from "../../utils/eyebrow";
import { injectLocal } from "@vueuse/core";
import { tv } from "../../utils/tv";
import { nextTick, watch, type ShallowRef } from "vue";
import { isJsonObject } from "../../utils/json";
import type {
  Data,
  TableFilter,
  TableSharedData,
  TableUrlFilter,
} from "./TableRoot.vue";
import TableMenuFilter from "./MenuFilter.vue";
import { resolveDataComponent } from "../../utils/dataComponent";
import { formatFilterValue } from "../../composables/table/utils/formatFilterValue";
import { filterEditorValue } from "../../composables/table/utils/filterEditorValue";
import { clearTableFiltersLabelKey } from "../../composables/table/utils/clearTableFilters";
import {
  type RelationFilterSource,
  useRelationFilterLabels,
} from "../../composables/table/useRelationFilterLabels";

const theme = tv({
  slots: {
    root: "flex flex-wrap items-center gap-2 border-b-thin border-default bg-(--dms-bg-muted) py-2.5 ps-4.5 pe-3.5",
    list: "flex min-w-0 flex-wrap items-center gap-2",

    item: "flex h-7 max-w-full min-w-0 items-stretch divide-x-thin divide-default overflow-hidden rounded-(--dms-radius-card) border-(length:--dms-card-border-width) border-accented bg-(--ui-bg) text-xs shadow-(--dms-control-shadow) has-[[data-state=open]]:border-primary has-[[data-state=open]]:text-primary has-[[data-state=open]]:shadow-halo-sm",
    chip: "flex min-w-0 items-stretch divide-x-thin divide-default hover:bg-elevated/60",
    chipTrigger: "gap-0 rounded-none p-0 font-normal",
    label:
      "flex shrink-0 items-center gap-1.5 px-2 font-semibold whitespace-nowrap text-highlighted [&>svg]:size-3.5 [&>svg]:text-dimmed",
    mode: "min-w-0 shrink-[3] truncate px-2 font-label text-2xs leading-6.5 font-medium text-muted",
    value:
      "max-w-48 min-w-9 truncate px-2 leading-6.5 font-semibold text-primary",
    remove:
      "grid w-6.5 place-items-center rounded-none p-0 font-normal text-dimmed hover:bg-elevated hover:text-highlighted [&>svg]:size-3.5",
    editor: "grid w-72 gap-2 p-3",
    editorLabel: `${EYEBROW_CLASS} text-dimmed`,
    inputWrapper: "w-full",
    emptyValue: "text-muted",
    actions: "ms-auto flex shrink-0 items-center gap-1.5",
    popover: "w-72",
  },
  variants: {
    pinned: {
      true: { item: "border-dashed" },
    },
  },
});

const EMPTY_FILTER_VALUE = "—";

const tableSharedData =
  injectLocal<ShallowRef<TableSharedData<T>>>("tableSharedData");
const { t } = useI18n();
const { processI18n } = useTranslation();

const appConfig = useDmsAppConfig();

const uiVariant = atomTheme("tableFiltersRow", theme);
const ui = computed(() => uiVariant());

const filters = computed({
  get: () => tableSharedData?.value?.columnFiltersState.value || [],
  set: (val) => {
    if (tableSharedData?.value) {
      tableSharedData.value.columnFiltersState.value = val;
    }
  },
});

const columns = computed(() =>
  (tableSharedData?.value?.labeledColumns.value || []).map((col) => ({
    id: col.column.id,
    label: col.label,
    type: col.column.columnDef.type,
  })),
);

const getColumn = (accessorKey: string) =>
  columns.value.find((col) => col.id === accessorKey);

const resolveFilterComponent = (filter: TableFilter) => {
  const column = getColumn(filter.accessorKey);
  if (!column?.type) return null;
  const candidate =
    column.type.filterComponents?.[filter.mode] ||
    column.type.filterComponents?.default;
  if (!candidate || candidate === "noInput") return null;

  const opts = candidate.options;
  if (!opts) return candidate;

  const placeholder = isString(opts.placeholder)
    ? processI18n(opts.placeholder)
    : opts.placeholder;
  const items = Array.isArray(opts.items)
    ? opts.items.map((item) =>
        isJsonObject(item)
          ? {
              ...item,
              label: isString(item.label)
                ? processI18n(item.label)
                : item.label,
            }
          : item,
      )
    : opts.items;

  return { ...candidate, options: { ...opts, placeholder, items } };
};

const resolveFilterEditor = (filter: TableFilter) =>
  resolveDataComponent(resolveFilterComponent(filter), resolveDmsComponent);

const updateFilterValue = (index: number, value: TableFilter["value"]) => {
  const updated = [...filters.value];
  const current = updated[index];
  if (!current) return;
  updated[index] = { ...current, value };
  filters.value = updated;
};

const deleteFilter = (index: number) => {
  tableSharedData?.value?.deleteFilter(index);
};

const urlFilters = computed(() => tableSharedData?.value?.urlFilters ?? []);

const urlFilterLabel = (filter: TableUrlFilter): string =>
  (filter.label && processI18n(filter.label)) ||
  getColumn(filter.accessorKey)?.label ||
  filter.param;

const removeUrlFilter = (filter: TableUrlFilter) => {
  tableSharedData?.value?.emits("removeUrlFilter", filter.param);
};

const clearable = computed(
  () => tableSharedData?.value?.clearableFilters.value,
);
const canClear = computed(
  () => !!clearable.value?.filters || !!clearable.value?.search,
);
const reset = async () => {
  await tableSharedData?.value?.resetFilters();
};

const addFilterOpen = ref(false);

/** The column whose chip has its value editor open. */
const editingFilter = ref<string>();

const setEditorOpen = (accessorKey: string, open: boolean) => {
  if (open) editingFilter.value = accessorKey;
  else if (editingFilter.value === accessorKey) editingFilter.value = undefined;
};

const hasNoValue = (filter: TableFilter): boolean =>
  filter.value === undefined ||
  filter.value === null ||
  filter.value === "" ||
  (Array.isArray(filter.value) && filter.value.length === 0);

/**
 * Opens the editor of a filter added with no value, so its chip never sits
 * there empty ("—") waiting for a second click.
 */
const openEditorOfAddedFilter = async (keys: string[], previous: string[]) => {
  const addedKey = keys.find((key) => !previous.includes(key));
  const added = filters.value.find((filter) => filter.accessorKey === addedKey);
  if (!added || !hasNoValue(added) || !resolveFilterComponent(added)) return;
  await nextTick();
  editingFilter.value = added.accessorKey;
};

watch(
  () => filters.value.map((filter) => filter.accessorKey),
  openEditorOfAddedFilter,
);

const { locale } = useI18n();
const { getDataType } = useDataTypes();

const editorValue = (
  filter: TableFilter,
): ReturnType<typeof filterEditorValue> => {
  const typeId = getColumn(filter.accessorKey)?.type?.id;
  return filterEditorValue(
    typeId ? getDataType(typeId) : undefined,
    filter.mode,
    filter.value,
  );
};

const itemLabels = (filter: TableFilter): string | undefined => {
  const items = resolveFilterComponent(filter)?.options?.items;
  if (!Array.isArray(items) || filter.value === undefined) return undefined;
  const values = Array.isArray(filter.value) ? filter.value : [filter.value];
  const labels = values.map((value) => {
    const item = items.find(
      (candidate) => isJsonObject(candidate) && candidate.value === value,
    );
    const label = isJsonObject(item) ? item.label : undefined;
    return label !== undefined ? String(label) : String(value);
  });
  return labels.length ? labels.join(", ") : undefined;
};

const relationSource = (
  filter: TableFilter,
): RelationFilterSource | undefined => {
  const column = getColumn(filter.accessorKey);
  const component = resolveFilterComponent(filter);
  if (!column?.type || !component) return undefined;
  const source = getDataType(column.type.id)?.selectSource?.(component.options);
  return source ? { ...source, value: filter.value } : undefined;
};

const { labelsOf: relationLabels } = useRelationFilterLabels(() =>
  [...urlFilters.value, ...filters.value].flatMap((filter) => {
    const source = relationSource(filter);
    return source ? [source] : [];
  }),
);

const displayValue = (filter: TableFilter): string => {
  const source = relationSource(filter);
  const names = source ? relationLabels(source) : [];
  if (names.length) return names.map((name) => name.label).join(", ");
  const labels = itemLabels(filter);
  if (labels) return labels;
  const formatted = formatFilterValue(
    filter,
    columns.value.map((column) => ({ ...column, value: column.id })),
    getDataType,
    locale.value,
  );
  return formatted || EMPTY_FILTER_VALUE;
};

const notFoundIds = (filter: TableFilter): string => {
  const source = relationSource(filter);
  if (!source) return "";
  return relationLabels(source)
    .flatMap((name) => (name.notFoundId ? [name.notFoundId] : []))
    .join(", ");
};

const chipTitle = (filter: TableFilter, label?: string): string =>
  [
    label ?? getColumn(filter.accessorKey)?.label,
    t(`dms.table.compare_mode.${filter.mode}`),
    displayValue(filter),
    notFoundIds(filter),
  ]
    .filter(Boolean)
    .join(" · ");
</script>

<template>
  <div :class="ui.root()" v-bind="atomMarker({ tableFiltersRow: 'default' })">
    <ul :class="ui.list()">
      <li
        v-for="filter in urlFilters"
        :key="`url-${filter.param}`"
        :class="ui.item()"
        data-dms-url-filter
      >
        <span
          :class="ui.chip()"
          :title="chipTitle(filter, urlFilterLabel(filter))"
        >
          <span :class="ui.label()">{{ urlFilterLabel(filter) }}</span>
          <span :class="ui.mode()">
            {{ t(`dms.table.compare_mode.${filter.mode}`) }}
          </span>
          <span :class="ui.value()">{{ displayValue(filter) }}</span>
        </span>
        <UButton
          color="neutral"
          variant="ghost"
          :class="ui.remove()"
          :aria-label="t('dms.button.delete')"
          @click="removeUrlFilter(filter)"
        >
          <UIcon :name="appConfig.ui.icons.close" />
        </UButton>
      </li>
      <li
        v-for="(filter, index) in filters"
        :key="`${filter.accessorKey}-${index}`"
        :class="ui.item({ pinned: !!filter.pinned })"
      >
        <UPopover
          :open="editingFilter === filter.accessorKey"
          :content="{ align: 'start', sideOffset: 6 }"
          @update:open="setEditorOpen(filter.accessorKey, $event)"
        >
          <UButton
            color="neutral"
            variant="ghost"
            :class="[ui.chip(), ui.chipTrigger()]"
            :title="chipTitle(filter)"
          >
            <span :class="ui.label()">
              {{ getColumn(filter.accessorKey)?.label }}
            </span>
            <span :class="ui.mode()">
              {{ t(`dms.table.compare_mode.${filter.mode}`) }}
            </span>
            <span :class="ui.value()">{{ displayValue(filter) }}</span>
          </UButton>

          <template #content>
            <div :class="ui.editor()">
              <span :class="ui.editorLabel()">
                {{ getColumn(filter.accessorKey)?.label }} ·
                {{ t(`dms.table.compare_mode.${filter.mode}`) }}
              </span>
              <Suspense>
                <Component
                  :is="resolveFilterEditor(filter)"
                  v-if="resolveFilterComponent(filter)"
                  :model-value="editorValue(filter)"
                  :class="ui.inputWrapper()"
                  v-bind="
                    JSON.parse(
                      JSON.stringify({
                        ...(resolveFilterComponent(filter)?.options || {}),
                      }),
                    )
                  "
                  @update:model-value="updateFilterValue(index, $event)"
                />
                <span v-else :class="ui.emptyValue()">
                  {{ EMPTY_FILTER_VALUE }}
                </span>
              </Suspense>
            </div>
          </template>
        </UPopover>

        <UButton
          v-if="!filter.pinned"
          color="neutral"
          variant="ghost"
          :class="ui.remove()"
          :aria-label="t('dms.button.delete')"
          @click="deleteFilter(index)"
        >
          <UIcon :name="appConfig.ui.icons.close" />
        </UButton>
      </li>

      <li>
        <UPopover v-model:open="addFilterOpen">
          <UButton
            :icon="appConfig.ui.icons.plus"
            :label="t('dms.table.add_filter')"
            color="neutral"
            :variant="addFilterOpen ? 'soft' : 'ghost'"
            size="sm"
          />
          <template #content>
            <div :class="ui.popover()">
              <TableMenuFilter is-form-only @submit="addFilterOpen = false" />
            </div>
          </template>
        </UPopover>
      </li>
    </ul>

    <div v-if="canClear && clearable" :class="ui.actions()">
      <UButton
        :label="t(clearTableFiltersLabelKey(clearable))"
        :icon="appConfig.ui.icons.close"
        color="neutral"
        variant="ghost"
        size="sm"
        @click="reset"
      />
    </div>
  </div>
</template>
