<script setup lang="ts" generic="T extends Data">
import { atomTheme } from "../../atoms/themeOverride";
import { atomMarker } from "../../atoms/marker";
import { readableNumberFormat } from "#dms-core/app/utils/formatter";
import { injectLocal, useIntersectionObserver } from "@vueuse/core";
import { tv } from "../../utils/tv";
import { useTemplateRef, type ShallowRef } from "vue";

import type { TableSharedData, Data } from "./TableRoot.vue";
import { DEFAULT_PAGE_SIZE } from "../../composables/table/constants";
import { formatCountLabel } from "../../composables/table/utils/archivedCount";
import { pageSizeOptions } from "../../composables/table/utils/pageSizeOptions";
import { toneTextClass } from "../../utils/tone";

const theme = tv({
  slots: {
    root: "flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t-thin border-default bg-(--dms-bg-muted) py-2.5 ps-4.5 pe-3.5 text-xs text-muted",

    lead: "flex shrink-0 items-center gap-x-4",
    info: "shrink-0",
    count: "font-label font-semibold tabular-nums text-default",
    pageSize: "flex items-center gap-2",
    pageSizeLabel: "text-xs font-normal text-muted",
    pageSizeContainer: "mt-0",
    pageSizeSelect: "w-17 font-label",
    separator: "h-3.5 w-px bg-(--ui-border-accented)",
    actions: "ms-auto flex items-center gap-0.5",
    pageInfo: "me-1.5 tabular-nums",
    pageNumber: "font-label font-semibold text-default",

    navButton: "text-muted hover:text-highlighted max-sm:size-8",
    hint: "ms-auto inline-flex min-w-0 items-center gap-1.5 text-xs text-muted",
    hintIcon: "size-3.5 shrink-0 text-dimmed",

    hintText: "truncate max-sm:whitespace-normal",

    placeholderCount: "h-3 w-20 rounded-sm",
    placeholderPager: "ms-auto h-3 w-24 rounded-sm",
    placeholderRoot: "min-h-12.25",

    summary: "inline-flex items-center gap-1.5 whitespace-nowrap",
    summarySeparator: "text-dimmed",
    summaryValue: "font-label font-semibold tabular-nums text-default",
    summaryPlaceholder: "h-3 w-10 rounded-sm",
    legend: "flex flex-wrap items-center gap-x-3 gap-y-1",
    legendItem: "inline-flex items-center gap-1.5",
    legendDot: "size-2 shrink-0 rounded-pill bg-current",
  },
});

const appConfig = useDmsAppConfig();

const tableSharedDataRef =
  injectLocal<ShallowRef<TableSharedData<T>>>("tableSharedData");
const tableSharedData = computed(() => tableSharedDataRef?.value);

const { t, locale } = useI18n();
const numberFormat = computed(() => readableNumberFormat(locale.value));

const rowCount = computed(() => tableSharedData.value?.rowCount ?? 0);
const firstPageLoading = computed(
  () => !!tableSharedData.value?.firstPageLoading,
);

const pageSize = computed({
  get: () =>
    tableSharedData.value?.paginationState.value.pageSize || DEFAULT_PAGE_SIZE,
  set: (value: number) => {
    const state = tableSharedData.value?.paginationState;
    if (!state) return;
    state.value = { ...state.value, pageSize: value, pageIndex: 0 };
  },
});

const pageSizeItems = computed(() =>
  pageSizeOptions(tableSharedData.value?.defaultPageSize, pageSize.value),
);

const pageCount = computed(() =>
  Math.max(Math.ceil(rowCount.value / pageSize.value), 1),
);

const { processI18n } = useTranslation();

const showPageSize = computed(
  () => tableSharedData.value?.chrome.value.pageSize ?? true,
);
const showPager = computed(() => showPageSize.value || pageCount.value > 1);

const countLabel = computed(() => tableSharedData.value?.footer?.countLabel);
const summaries = computed(
  () => tableSharedData.value?.footer?.summaries ?? [],
);
const legend = computed(() => tableSharedData.value?.footer?.legend ?? []);
const legendDotClass = (color?: string) =>
  toneTextClass(color) || "text-dimmed";

const accumulation = computed(() => tableSharedData.value?.accumulation);
/**
 * The rows last listed, which a refused page (none shown) leaves as it was.
 * It keys the sentinel: a new element gets a new visibility report, so a
 * footer still on screen after a page loads the next one.
 */
const lastShownCount = computed<number>(
  (previous) => accumulation.value?.shown || (previous ?? 0),
);
const sentinel = useTemplateRef<HTMLElement>("sentinel");
useIntersectionObserver(sentinel, ([entry]) => {
  const growing = accumulation.value;
  if (entry?.isIntersecting && growing?.hasMore && !growing.loading) {
    growing.load();
  }
});

const hint = computed(() => {
  const text = tableSharedData.value?.footer?.hint;
  return text ? processI18n(text) : undefined;
});

const currentPage = computed(
  () => (tableSharedData.value?.paginationState.value.pageIndex || 0) + 1,
);

const uiTablePaginationVariant = atomTheme("tablePagination", theme);
const uiTablePagination = computed(() => uiTablePaginationVariant());
</script>

<template>
  <div
    v-if="firstPageLoading"
    aria-hidden="true"
    :class="[uiTablePagination.root(), uiTablePagination.placeholderRoot()]"
    v-bind="atomMarker({ tablePagination: 'default' })"
  >
    <USkeleton
      :aria-label="t('dms.a11y.loading')"
      :class="uiTablePagination.placeholderCount()"
    />
    <USkeleton
      :aria-label="t('dms.a11y.loading')"
      :class="uiTablePagination.placeholderPager()"
    />
  </div>
  <nav
    v-else-if="rowCount"
    :class="uiTablePagination.root()"
    v-bind="atomMarker({ tablePagination: 'default' })"
    :aria-label="t('dms.pagination.label')"
  >
    <span :class="uiTablePagination.lead()">
      <i18n-t
        v-if="accumulation"
        keypath="dms.pagination.shown_of"
        scope="global"
        tag="span"
        :class="uiTablePagination.info()"
      >
        <template #shown>
          <span :class="uiTablePagination.count()">
            {{ numberFormat.format(accumulation.shown) }}
          </span>
        </template>
        <template #count>
          <span :class="uiTablePagination.count()">
            {{ numberFormat.format(rowCount) }}
          </span>
        </template>
      </i18n-t>
      <span v-else-if="countLabel" :class="uiTablePagination.info()">
        {{
          formatCountLabel(
            t,
            rowCount,
            numberFormat.format(rowCount),
            countLabel,
          )
        }}
      </span>
      <i18n-t
        v-else
        keypath="dms.pagination.count"
        :plural="rowCount"
        scope="global"
        tag="span"
        :class="uiTablePagination.info()"
      >
        <template #count>
          <span :class="uiTablePagination.count()">
            {{ numberFormat.format(rowCount) }}
          </span>
        </template>
      </i18n-t>

      <template v-if="showPageSize && !accumulation">
        <span aria-hidden="true" :class="uiTablePagination.separator()" />
        <UFormField
          :label="t('dms.table.page_size_title')"
          :ui="{
            root: uiTablePagination.pageSize(),
            label: uiTablePagination.pageSizeLabel(),
            container: uiTablePagination.pageSizeContainer(),
          }"
        >
          <USelect
            v-model="pageSize"
            :items="pageSizeItems"
            size="xs"
            :class="uiTablePagination.pageSizeSelect()"
          />
        </UFormField>
      </template>
    </span>

    <span
      v-for="summary in summaries"
      :key="summary.id"
      :class="uiTablePagination.summary()"
    >
      <span aria-hidden="true" :class="uiTablePagination.summarySeparator()">
        ·
      </span>
      {{ summary.label }}
      <USkeleton
        v-if="summary.value === undefined"
        :aria-label="t('dms.a11y.loading')"
        aria-hidden="true"
        :class="uiTablePagination.summaryPlaceholder()"
      />
      <span v-else :class="uiTablePagination.summaryValue()">
        <component :is="() => summary.value" />
      </span>
    </span>

    <span v-if="legend.length" :class="uiTablePagination.legend()">
      <span
        v-for="item in legend"
        :key="item.label"
        :class="uiTablePagination.legendItem()"
      >
        <span
          aria-hidden="true"
          :class="[uiTablePagination.legendDot(), legendDotClass(item.color)]"
        />
        {{ item.label }}
      </span>
    </span>

    <template v-if="accumulation">
      <UButton
        v-if="accumulation.mode === 'loadMore' && accumulation.hasMore"
        :label="t('dms.pagination.load_more')"
        :loading="accumulation.loading"
        icon="i-ph-arrow-down"
        color="neutral"
        variant="outline"
        size="xs"
        :class="uiTablePagination.actions()"
        @click="accumulation.load()"
      />
      <div
        v-else-if="accumulation.mode === 'infinite' && accumulation.hasMore"
        :key="lastShownCount"
        ref="sentinel"
        :class="uiTablePagination.actions()"
      >
        <UIcon
          v-if="accumulation.loading"
          name="i-ph-spinner"
          class="text-dimmed size-4 animate-spin"
        />
      </div>
    </template>

    <span v-if="hint" :class="uiTablePagination.hint()">
      <UIcon name="i-ph-info" :class="uiTablePagination.hintIcon()" />
      <span :class="uiTablePagination.hintText()" :title="hint">
        {{ hint }}
      </span>
    </span>

    <div
      v-if="showPager && !accumulation"
      :class="uiTablePagination.actions({ class: hint ? 'ms-0' : undefined })"
    >
      <i18n-t
        keypath="dms.pagination.current_page"
        scope="global"
        tag="span"
        :class="uiTablePagination.pageInfo()"
      >
        <template #currentPage>
          <span :class="uiTablePagination.pageNumber()">{{ currentPage }}</span>
        </template>
        <template #totalPages>
          <span :class="uiTablePagination.pageNumber()">{{ pageCount }}</span>
        </template>
      </i18n-t>

      <template v-if="pageCount > 1">
        <UButton
          :disabled="!tableSharedData?.table.getCanPreviousPage()"
          :icon="appConfig.ui.icons.chevronDoubleLeft"
          :aria-label="t('dms.pagination.first_page')"
          color="neutral"
          variant="ghost"
          size="sm"
          square
          :class="uiTablePagination.navButton()"
          @click="tableSharedData?.table.firstPage()"
        />
        <UButton
          :disabled="!tableSharedData?.table.getCanPreviousPage()"
          :icon="appConfig.ui.icons.chevronLeft"
          :aria-label="t('dms.pagination.previous_page')"
          color="neutral"
          variant="ghost"
          size="sm"
          square
          :class="uiTablePagination.navButton()"
          @click="tableSharedData?.table.previousPage()"
        />
        <UButton
          :disabled="!tableSharedData?.table.getCanNextPage()"
          :icon="appConfig.ui.icons.chevronRight"
          :aria-label="t('dms.pagination.next_page')"
          color="neutral"
          variant="ghost"
          size="sm"
          square
          :class="uiTablePagination.navButton()"
          @click="tableSharedData?.table.nextPage()"
        />
        <UButton
          :disabled="!tableSharedData?.table.getCanNextPage()"
          :icon="appConfig.ui.icons.chevronDoubleRight"
          :aria-label="t('dms.pagination.last_page')"
          color="neutral"
          variant="ghost"
          size="sm"
          square
          :class="uiTablePagination.navButton()"
          @click="tableSharedData?.table.lastPage()"
        />
      </template>
    </div>
  </nav>
</template>
