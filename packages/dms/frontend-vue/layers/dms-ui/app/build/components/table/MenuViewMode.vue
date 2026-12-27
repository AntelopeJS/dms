<script setup lang="ts" generic="T extends Data">
import { atomTheme } from "../../atoms/themeOverride";
import { atomMarker } from "../../atoms/marker";
import { injectLocal } from "@vueuse/core";
import ULink from "@nuxt/ui/components/Link.vue";
import { tv } from "../../utils/tv";
import type { ModelRef, ShallowRef } from "vue";
import type {
  KanbanGroupByOption,
  TableSharedData,
  Data,
} from "./TableRoot.vue";
import {
  GROUPED_DISPLAY_ID,
  KANBAN_DISPLAY_ID,
} from "../../../composables/table-view/types";

const theme = tv({
  slots: {
    root: "divide-default divide-y-thin",
    list: "max-h-72 overflow-y-auto p-1.5",
    item: "text-default hover:bg-accented/30 relative flex w-full cursor-default select-none items-center gap-1.5 rounded-sm py-1 pl-2 pr-1 text-start text-sm outline-none focus-visible:bg-accented/30",
    leadingIcon:
      "size-4 text-dimmed group-hover:text-default transition-colors",
    itemLabel: "grow truncate",
    checkIcon: "text-primary size-4",
    sectionTitle: "text-muted px-3 pt-2 text-xs font-medium",
  },
});

const tableSharedDataRef =
  injectLocal<ShallowRef<TableSharedData<T>>>("tableSharedData");
const tableSharedData = computed(() => tableSharedDataRef?.value);

const { t } = useI18n();

const appConfig = useDmsAppConfig();

const activeDisplay = computed(
  () => tableSharedData.value?.activeDisplayState.value ?? "table",
);

const setActiveDisplay = (id: string) => {
  if (!tableSharedData.value) return;
  tableSharedData.value.activeDisplayState.value = id;
};

const displayItems = computed(() => tableSharedData.value?.displays ?? []);

/** The group-by a display lets the user pick, and the model it edits. */
interface DisplayGroupBy {
  options: KanbanGroupByOption[];
  state: ModelRef<string>;
}

type DisplayGroupByReader = (
  shared: TableSharedData<T>,
) => DisplayGroupBy | undefined;

const DISPLAY_GROUP_BY = new Map<string, DisplayGroupByReader>([
  [
    KANBAN_DISPLAY_ID,
    (shared) => ({
      options: shared.kanbanGroupByOptions,
      state: shared.kanbanGroupByState,
    }),
  ],
  [
    GROUPED_DISPLAY_ID,
    (shared) => ({
      options: shared.groupedGroupByOptions,
      state: shared.groupedGroupByState,
    }),
  ],
]);

const activeGroupBy = computed(() => {
  const shared = tableSharedData.value;
  const read = DISPLAY_GROUP_BY.get(activeDisplay.value);
  return shared && read ? read(shared) : undefined;
});

const groupByOptions = computed(() => activeGroupBy.value?.options ?? []);
const groupByField = computed(() => activeGroupBy.value?.state.value);

const selectGroupBy = (value: string) => {
  if (!activeGroupBy.value) return;
  activeGroupBy.value.state.value = value;
};

const showGroupBy = computed(() => groupByOptions.value.length > 0);

const uiTableMenuViewModeVariant = atomTheme("tableMenuViewMode", theme);
const uiTableMenuViewMode = computed(() => uiTableMenuViewModeVariant());
</script>

<template>
  <div
    :class="uiTableMenuViewMode.root()"
    v-bind="atomMarker({ tableMenuViewMode: 'default' })"
  >
    <ul :class="uiTableMenuViewMode.list()">
      <li v-for="display in displayItems" :key="display.id">
        <ULink
          raw
          :class="uiTableMenuViewMode.item()"
          :aria-pressed="activeDisplay === display.id"
          @click="setActiveDisplay(display.id)"
        >
          <Icon
            :name="display.icon"
            :class="uiTableMenuViewMode.leadingIcon()"
          />
          <span :class="uiTableMenuViewMode.itemLabel()">
            {{ t(display.label) }}
          </span>
          <Icon
            v-if="activeDisplay === display.id"
            :name="appConfig.ui.icons.check"
            :class="uiTableMenuViewMode.checkIcon()"
          />
        </ULink>
      </li>
    </ul>

    <div v-if="showGroupBy">
      <p :class="uiTableMenuViewMode.sectionTitle()">
        {{ t("dms.table.kanban.group_by") }}
      </p>
      <ul :class="uiTableMenuViewMode.list()">
        <li v-for="option in groupByOptions" :key="option.value">
          <ULink
            raw
            :class="uiTableMenuViewMode.item()"
            :aria-pressed="groupByField === option.value"
            @click="selectGroupBy(option.value)"
          >
            <span :class="uiTableMenuViewMode.itemLabel()">
              {{ option.label }}
            </span>
            <Icon
              v-if="groupByField === option.value"
              :name="appConfig.ui.icons.check"
              :class="uiTableMenuViewMode.checkIcon()"
            />
          </ULink>
        </li>
      </ul>
    </div>
  </div>
</template>
