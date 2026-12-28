<script setup lang="ts" generic="T extends Data">
import { atomTheme } from "../../atoms/themeOverride";
import { atomMarker } from "../../atoms/marker";
import { injectLocal, useFocusWithin } from "@vueuse/core";
import { moveRadio, radioTabindex } from "../../utils/radioKeys";
import { tv } from "../../utils/tv";
import { nextTick, type ShallowRef } from "vue";

import TableMenu from "./TableMenu.vue";
import type { Data, TableFilter, TableSharedData } from "./TableRoot.vue";
import { KANBAN_DISPLAY_ID } from "../../../composables/table-view/types";
import type { CustomButton } from "../../../composables/table-view/types/custom-button";
import { useTableContext } from "../../composables/table/useTableContext";
import {
  createTableViewShiftFShortcut,
  tableSearchShortcuts,
} from "../../../composables/table-view/shortcuts/tableViewShiftF";
import {
  FULL_TABLE_CHROME,
  type ResolvedTableChrome,
} from "../../composables/table-view/utils/chrome";
import {
  applyQuickFilter,
  quickFilterButtonLabel,
  quickFilterValue,
  type ResolvedQuickFilter,
} from "../../composables/table-view/utils/quickFilters";
import DmsSearchInput from "../form/SearchInput.vue";
import DmsDisabledReason from "../button/DisabledReason.vue";

export interface TableActionsProps {
  canAddRow?: boolean;
  /** The add action's configured label (`$`: i18n key); "New entry" without. */
  addLabel?: string;
  /** The add action's configured icon; the theme's plus without. */
  addIcon?: string;
  /** Shows the archive mode toggle, bound to the `showArchived` model. */
  archiveToggle?: boolean;
  customButtons?: CustomButton[];
  onCustomButton?: (button: CustomButton) => void;
  /** Which controls are drawn; the full chrome by default. */
  chrome?: ResolvedTableChrome;
  /** Placeholder of the search field. */
  searchPlaceholder?: string;
  /** Key opening the search (`defineShortcuts` notation); `shift_f` else. */
  searchShortcut?: string;
  /** Dropdown filters writing their column's filter. */
  quickFilters?: ResolvedQuickFilter[];
}

const theme = tv({
  slots: {
    root: "flex flex-wrap items-center gap-1.5",
    base: "flex items-center gap-0.5",
    search: "flex items-center",
    searchContainer:
      "transition-width relative overflow-hidden duration-300 ease-in-out",

    searchField: "w-60 max-sm:w-full",

    quickFilterGroup: "inline-flex",
    quickFilter: "max-sm:h-8",
    quickFilterClear: "rounded-s-none border-s-thin border-default max-sm:h-8",

    trigger:
      "text-muted hover:bg-elevated hover:text-highlighted max-sm:size-8",
    triggerIndicatorHost: "relative inline-flex",
    triggerIndicator:
      "pointer-events-none absolute top-1 right-1 size-1.5 rounded-pill bg-(--dms-accent-fill) ring-2 ring-(--ui-bg)",

    separator: "mx-1 h-4.5 w-px bg-(--ui-border) max-sm:hidden",

    displaySwitch:
      "inline-flex h-7 items-center gap-0.5 rounded-md border-thin border-default bg-(--dms-bg-muted) p-0.5 max-sm:h-8",
    displaySwitchItem:
      "inline-flex h-full items-center rounded-sm px-1.75 font-normal text-muted transition-colors hover:bg-transparent hover:text-highlighted [&>svg]:size-3.75",
    groupBy:
      "inline-flex h-7 items-center gap-1.5 rounded-pill border-thin border-accented px-2.75 font-label text-xs font-normal text-muted hover:bg-transparent hover:text-highlighted max-sm:h-8",
    groupByValue: "font-semibold text-default",

    archiveToggle: "max-sm:h-8",

    add: "hidden sm:flex",
    addMobile: "size-8 sm:hidden",
  },
  variants: {
    searchActive: {
      true: {
        searchContainer: "w-40 sm:w-55",
      },
      false: {
        searchContainer: "w-0",
      },
    },
    triggerOn: {
      true: {
        trigger: "bg-accented text-highlighted",
      },
    },
    displayActive: {
      true: {
        displaySwitchItem:
          "bg-(--ui-bg) text-highlighted shadow-(--dms-control-shadow-tile) ring ring-(--ui-border-accented) hover:bg-(--ui-bg)",
      },
    },
    archiveOn: {
      true: {
        archiveToggle:
          "bg-(--dms-warning-tint) text-warning ring-(--dms-warning-line) hover:bg-(--dms-warning-tint) hover:text-warning",
      },
    },
    quickFilterOn: {
      true: {
        quickFilter: "text-highlighted",
      },
    },
    quickFilterClearable: {
      true: {
        quickFilter: "rounded-e-none",
      },
    },
  },
});

const props = defineProps<TableActionsProps>();

const showArchived = defineModel<boolean>("showArchived", { default: false });

const chrome = computed(() => props.chrome ?? FULL_TABLE_CHROME);
const showSearch = computed(
  () => capabilities.value.search && chrome.value.search !== "none",
);
const isSearchField = computed(() => chrome.value.search === "field");

const hasIconControls = computed(
  () =>
    (showSearch.value && !isSearchField.value) ||
    (capabilities.value.filters && chrome.value.filters) ||
    showSortControl.value ||
    chrome.value.refresh ||
    chrome.value.menu,
);

const tableSharedData = useTableContext<T>();

const capabilities = computed(() => tableSharedData.activeCapabilities.value);

const hasSortableColumns = computed(() =>
  tableSharedData.labeledColumns.value.some((col) => col.column.getCanSort()),
);
const showSortControl = computed(
  () =>
    capabilities.value.sorting &&
    chrome.value.sorting &&
    hasSortableColumns.value,
);

const appConfig = useDmsAppConfig();

const { t } = useI18n();
const { processI18n } = useTranslation();
const addRowLabel = computed(() =>
  props.addLabel ? processI18n(props.addLabel) : t("dms.table.new_row"),
);
const addRowIcon = computed(() => props.addIcon ?? appConfig.ui.icons.plus);

const searchActive = ref(false);
const searchInputRef = ref<{ $el: HTMLElement }>();
const searchSectionRef = ref<HTMLElement>();

const { focused: searchAreaFocused } = useFocusWithin(searchSectionRef);

watch(
  () => tableSharedData.globalFilterState.value,
  (newValue) => {
    if (newValue === undefined && searchActive.value) {
      searchActive.value = false;
    }
    if (newValue && !searchActive.value) searchActive.value = true;
  },
  { immediate: true },
);

tableSharedData.onFiltersCleared(() => {
  if (!searchAreaFocused.value) searchActive.value = false;
});

watch(searchAreaFocused, async (isFocused) => {
  if (isFocused || !searchActive.value) return;
  await nextTick();
  if (searchAreaFocused.value || !searchActive.value) return;
  if (tableSharedData?.globalFilterState.value) return;
  searchActive.value = false;
});

const searchFieldRef = ref<{ $el: HTMLElement }>();

const focusSearchBar = () => {
  const host = isSearchField.value
    ? searchFieldRef.value
    : searchInputRef.value;
  host?.$el?.querySelector("input")?.focus();
};

const openSearch = async () => {
  searchActive.value = true;
  await nextTick();
  focusSearchBar();
};

const searchPlaceholderText = computed(() =>
  props.searchPlaceholder
    ? processI18n(props.searchPlaceholder)
    : t("dms.table.search_placeholder"),
);

const pickedQuickFilter = (filter: ResolvedQuickFilter): string | undefined =>
  quickFilterValue(tableSharedData.columnFiltersState.value, filter);

const quickFilterLabel = (filter: ResolvedQuickFilter): string =>
  quickFilterButtonLabel(
    filter,
    tableSharedData.columnFiltersState.value,
    chrome.value.filters,
  );

const isQuickFilterClearable = (filter: ResolvedQuickFilter): boolean =>
  !chrome.value.filters && pickedQuickFilter(filter) !== undefined;

const setQuickFilter = (
  filter: ResolvedQuickFilter,
  value: string | undefined,
) => {
  const { columnFiltersState, paginationState } = tableSharedData;
  columnFiltersState.value = applyQuickFilter(
    columnFiltersState.value,
    filter,
    value,
  );
  if (paginationState.value.pageIndex !== 0) {
    paginationState.value = { ...paginationState.value, pageIndex: 0 };
  }
};

const quickFilterItems = (filter: ResolvedQuickFilter) => {
  const picked = pickedQuickFilter(filter);
  return [
    [
      {
        label: filter.allLabel,
        type: "checkbox" as const,
        checked: picked === undefined,
        onSelect: () => setQuickFilter(filter, undefined),
      },
    ],
    filter.items.map((item) => ({
      label: item.label,
      type: "checkbox" as const,
      checked: item.value === picked,
      onSelect: () => setQuickFilter(filter, item.value),
    })),
  ];
};

const closeSearch = () => {
  tableSharedData.globalFilterState.value = "";
  searchActive.value = false;
};

const openSearchFromShortcut = createTableViewShiftFShortcut(
  searchActive,
  tableSharedData.globalFilterState,
  focusSearchBar,
);
defineShortcuts(
  computed(() =>
    tableSearchShortcuts(props.searchShortcut, openSearchFromShortcut),
  ),
);

const hasCustomFilterConfig = computed(() => {
  const filters = tableSharedData?.columnFiltersState.value || [];
  return filters.some((filter) => {
    if (!filter.pinned) return true;
    return !areEqualValues(filter.value, filter.initialValue);
  });
});

const areEqualValues = (
  a: TableFilter["value"],
  b: TableFilter["value"],
): boolean => {
  if (a === b) return true;
  if (a == null && b == null) return true;
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
};

const toggleFiltersRow = () => {
  if (!tableSharedData) return;
  tableSharedData.filtersRowOpenState.value =
    !tableSharedData.filtersRowOpenState.value;
};

const sortOpen = ref(false);
const menuOpen = ref(false);

const filtersRowOpen = computed(
  () => !!tableSharedData?.filtersRowOpenState.value,
);

const hasCustomSort = computed(() => !!tableSharedData?.hasCustomSort.value);

const sharedDataRef =
  injectLocal<ShallowRef<TableSharedData<T>>>("tableSharedData");
const displays = computed(() => sharedDataRef?.value?.displays ?? []);
const activeDisplay = computed(
  () => sharedDataRef?.value?.activeDisplayState.value,
);
const activeDisplayIndex = computed(() =>
  displays.value.findIndex((display) => display.id === activeDisplay.value),
);
const setActiveDisplay = (id: string) => {
  if (sharedDataRef?.value) sharedDataRef.value.activeDisplayState.value = id;
};

const groupByOptions = computed(
  () => sharedDataRef?.value?.kanbanGroupByOptions ?? [],
);
const groupByField = computed(
  () => sharedDataRef?.value?.kanbanGroupByState.value,
);
const showGroupBy = computed(
  () =>
    activeDisplay.value === KANBAN_DISPLAY_ID &&
    groupByOptions.value.length > 1,
);
const groupByLabel = computed(
  () =>
    groupByOptions.value.find((option) => option.value === groupByField.value)
      ?.label ?? "",
);
const groupByItems = computed(() =>
  groupByOptions.value.map((option) => ({
    label: option.label,
    type: "checkbox" as const,
    checked: option.value === groupByField.value,
    onSelect: () => {
      if (sharedDataRef?.value) {
        sharedDataRef.value.kanbanGroupByState.value = option.value;
      }
    },
  })),
);

const hasTrailingButtons = computed(
  () =>
    props.canAddRow ||
    props.archiveToggle ||
    (props.customButtons?.length ?? 0) > 0,
);

const uiTableActionsVariant = atomTheme("tableActions", theme);
const uiTableActions = computed(() => uiTableActionsVariant());
</script>

<template>
  <div
    :class="uiTableActions.root()"
    v-bind="atomMarker({ tableActions: 'default' })"
  >
    <DmsSearchInput
      v-if="showSearch && isSearchField"
      ref="searchFieldRef"
      v-model="tableSharedData!.globalFilterState.value"
      :placeholder="searchPlaceholderText"
      size="sm"
      :class="uiTableActions.searchField()"
      @keydown.esc="closeSearch"
    />

    <div
      v-for="filter in props.quickFilters ?? []"
      :key="filter.field"
      :class="uiTableActions.quickFilterGroup()"
    >
      <UDropdownMenu
        :items="quickFilterItems(filter)"
        :content="{ align: 'end' }"
        :ui="{ content: 'min-w-48' }"
      >
        <UButton
          size="sm"
          color="neutral"
          :variant="pickedQuickFilter(filter) ? 'soft' : 'outline'"
          :icon="filter.icon"
          :label="quickFilterLabel(filter)"
          :aria-label="filter.label"
          :disabled="filter.pending"
          :class="
            uiTableActions.quickFilter({
              quickFilterOn: !!pickedQuickFilter(filter),
              quickFilterClearable: isQuickFilterClearable(filter),
            })
          "
        />
      </UDropdownMenu>
      <UButton
        v-if="isQuickFilterClearable(filter)"
        size="sm"
        color="neutral"
        variant="soft"
        :icon="appConfig.ui.icons.close"
        :aria-label="t('dms.table.quick_filter.clear', { label: filter.label })"
        :class="uiTableActions.quickFilterClear()"
        @click="setQuickFilter(filter, undefined)"
      />
    </div>

    <div v-if="hasIconControls" :class="uiTableActions.base()">
      <div
        v-if="showSearch && !isSearchField"
        ref="searchSectionRef"
        :class="uiTableActions.search()"
      >
        <UButton
          v-if="!searchActive"
          icon="i-ph-magnifying-glass"
          color="neutral"
          variant="ghost"
          size="sm"
          square
          :aria-label="t('dms.table.search_open')"
          :class="uiTableActions.trigger()"
          @click="openSearch"
        />

        <div :class="uiTableActions.searchContainer({ searchActive })">
          <UInput
            v-if="searchActive"
            ref="searchInputRef"
            v-model="tableSharedData!.globalFilterState.value"
            :placeholder="searchPlaceholderText"
            :aria-label="searchPlaceholderText"
            icon="i-ph-magnifying-glass"
            size="sm"
            class="w-full"
            autofocus
            @keydown.esc="closeSearch"
          >
            <template #trailing>
              <UKbd value="Esc" size="sm" />
            </template>
          </UInput>
        </div>
      </div>

      <span
        v-if="capabilities.filters && chrome.filters"
        id="filter-trigger"
        :class="uiTableActions.triggerIndicatorHost()"
      >
        <UButton
          icon="i-ph-funnel"
          color="neutral"
          variant="ghost"
          size="sm"
          square
          :class="
            uiTableActions.trigger({
              triggerOn: filtersRowOpen || hasCustomFilterConfig,
            })
          "
          :aria-label="t('dms.table.filters_title')"
          @click="toggleFiltersRow"
        />
        <span
          v-if="hasCustomFilterConfig"
          :class="uiTableActions.triggerIndicator()"
        />
      </span>

      <UPopover v-if="showSortControl" v-model:open="sortOpen">
        <span
          id="sorting-trigger"
          :class="uiTableActions.triggerIndicatorHost()"
        >
          <UButton
            icon="i-ph-arrows-down-up"
            :aria-label="t('dms.table.sort_title')"
            color="neutral"
            variant="ghost"
            size="sm"
            square
            :class="
              uiTableActions.trigger({ triggerOn: sortOpen || hasCustomSort })
            "
          />
          <span
            v-if="hasCustomSort"
            :class="uiTableActions.triggerIndicator()"
          />
        </span>

        <template #content>
          <TableMenu default-view="sort" />
        </template>
      </UPopover>

      <UButton
        v-if="chrome.refresh"
        id="refresh-trigger"
        icon="i-ph-arrows-clockwise"
        :aria-label="t('dms.button.refresh_data')"
        color="neutral"
        variant="ghost"
        size="sm"
        square
        :class="uiTableActions.trigger()"
        @click="tableSharedData!.emits('refresh')"
      />

      <UPopover v-if="chrome.menu" v-model:open="menuOpen">
        <UButton
          id="table-menu"
          :icon="appConfig.ui.icons.ellipsis"
          :aria-label="t('dms.table.options_title')"
          color="neutral"
          variant="ghost"
          size="sm"
          square
          :class="uiTableActions.trigger({ triggerOn: menuOpen })"
        />

        <template #content>
          <TableMenu />
        </template>
      </UPopover>
    </div>

    <template v-if="displays.length > 1">
      <span aria-hidden="true" :class="uiTableActions.separator()" />
      <div
        role="radiogroup"
        :aria-label="t('dms.table.view_mode_title')"
        :class="uiTableActions.displaySwitch()"
        @keydown="moveRadio"
      >
        <UTooltip
          v-for="(display, index) in displays"
          :key="display.id"
          :text="t(display.label)"
        >
          <UButton
            color="neutral"
            variant="ghost"
            role="radio"
            :aria-checked="activeDisplay === display.id"
            :tabindex="radioTabindex(index, activeDisplayIndex)"
            :aria-label="t(display.label)"
            :class="
              uiTableActions.displaySwitchItem({
                displayActive: activeDisplay === display.id,
              })
            "
            @click="setActiveDisplay(display.id)"
          >
            <UIcon :name="display.icon" />
          </UButton>
        </UTooltip>
      </div>
    </template>

    <UDropdownMenu v-if="showGroupBy" :items="groupByItems">
      <UButton
        color="neutral"
        variant="ghost"
        :class="uiTableActions.groupBy()"
      >
        {{ t("dms.table.kanban.group_by") }}
        <span :class="uiTableActions.groupByValue()">{{ groupByLabel }}</span>
        <UIcon :name="appConfig.ui.icons.chevronDown" class="size-3.5" />
      </UButton>
    </UDropdownMenu>

    <span
      v-if="hasTrailingButtons"
      aria-hidden="true"
      :class="uiTableActions.separator()"
    />

    <UButton
      v-if="archiveToggle"
      id="archive-toggle"
      :label="
        showArchived ? t('dms.table.archived') : t('dms.table.archive_toggle')
      "
      icon="i-ph-archive"
      color="neutral"
      variant="outline"
      size="sm"
      :aria-pressed="showArchived"
      :class="uiTableActions.archiveToggle({ archiveOn: showArchived })"
      @click="showArchived = !showArchived"
    />

    <DmsDisabledReason
      v-for="(button, index) in customButtons"
      :key="`custom-btn-${index}`"
      :reason="
        button.disabled && button.disabledReason
          ? processI18n(button.disabledReason)
          : undefined
      "
    >
      <UButton
        :label="processI18n(button.label)"
        :icon="button.icon"
        :variant="button.variant ?? 'outline'"
        :color="button.color ?? 'neutral'"
        :disabled="button.disabled"
        size="sm"
        @click="props.onCustomButton?.(button)"
      />
    </DmsDisabledReason>

    <UButton
      v-if="canAddRow"
      :label="addRowLabel"
      :icon="addRowIcon"
      :class="uiTableActions.add()"
      size="sm"
      @click="tableSharedData!.emits('add')"
    />
    <UButton
      v-if="canAddRow"
      :aria-label="addRowLabel"
      :icon="addRowIcon"
      :class="uiTableActions.addMobile()"
      size="sm"
      @click="tableSharedData!.emits('add')"
    />
  </div>
</template>
