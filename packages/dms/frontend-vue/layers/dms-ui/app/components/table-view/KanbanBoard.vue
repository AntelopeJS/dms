<script setup lang="ts" generic="T extends Data">
import { get } from "@nuxt/ui/runtime/utils/index.js";
import type { Data } from "../../build/components/table/TableRoot.vue";
import type { ComponentInfo } from "#dms-core/app/types/page";
import { resolveDataComponent } from "../../build/utils/dataComponent";
import { cssLength } from "../../build/utils/renderSafety";
import { uiColorVar } from "../../build/utils/tone";
import type { RowActionConfig } from "#dms-core/app/types/row-action";
import DmsBlockInlineStatus from "../../build/components/blocks/BlockInlineStatus.vue";
import SortableList, {
  type SortableListChange,
} from "../../build/components/sortable/SortableList.vue";
import {
  AccessMode,
  type TableViewColumn,
  type TableViewListResponse,
} from "../../composables/table-view/types";
import {
  buildKanbanColumns,
  type KanbanColumnDef,
} from "../../composables/table-view/kanban";
import type { TableViewDisplayContext } from "../../composables/table-view/types/display";
import {
  buildCardProps,
  cardFieldColumns,
  cardIdentity,
  cardSubtitle,
} from "../../build/composables/table-view/utils/card";
import { readSubline } from "../../build/composables/data-types/cellHelpers";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";
import { useCardFields } from "../../build/composables/table-view/useCardFields";
import { tableWriteErrorOptions } from "../../build/composables/table-view/utils/writeError";

export interface KanbanBoardProps<T extends Data> {
  location: string;
  columns: TableViewColumn[];
  labelKey?: string;
  rowIdKey?: string;
  cardFields?: string[];
  cardComponent?: ComponentInfo;
  /**
   * What a custom card is handed besides its row: the table's actions and
   * selection (see `TableViewCardProps`).
   */
  cardContext?: Pick<
    TableViewDisplayContext<T>,
    "columns" | "labelKey" | "rowIdKey" | "actions" | "selection"
  >;
  draggable?: boolean;
  /** Items fetched per column, shared with the table page size preference */
  columnPageSize?: number;
  /** CSS max-height of a column card list before it scrolls */
  columnMaxHeight?: string;
  /** Filters/search/sort query params shared with the table view */
  baseQuery: TableViewDisplayContext<T>["query"];
  componentId?: string;
  pageId?: string;
  /** Edit action config; gates dragging globally and per row (rule) */
  editAction?: boolean | RowActionConfig;
  /** Delete action config; gates the default card delete button per row */
  deleteAction?: boolean | RowActionConfig;
}

const DEFAULT_COLUMN_PAGE_SIZE = 10;
const DEFAULT_COLUMN_MAX_HEIGHT = "60vh";
const DEFAULT_ROW_ID_KEY = "_id";
const NEUTRAL_DOT_COLOR = "var(--ui-color-neutral-400)";

const SKELETON_CARD_COUNT = 3;

interface BoardCellState {
  items: T[];
  total: number;
  loadingMore: boolean;
}

type ListResponse = TableViewListResponse<T>;

const props = defineProps<KanbanBoardProps<T>>();

const emit = defineEmits<{
  "card-click": [item: T];
  "card-delete": [item: T];
  /** A card moved to another column and the change was saved. */
  moved: [item: T, column: KanbanColumnDef];
  /** The cards shown, column by column: what a row's drawer steps through. */
  "rows-shown": [items: T[]];
}>();

const groupByField = defineModel<string>("groupByField", { required: true });

const { $authFetch } = useAuthFetch();
const { processI18n } = useTranslation();
const { getDataType } = useDataTypes();
const { t } = useI18n();
const { processText } = useComposedText();
const toast = useToast();
const { presentError } = useApiErrorPresenter();

const rowIdKey = computed(() => props.rowIdKey ?? DEFAULT_ROW_ID_KEY);
const pageSize = computed(
  () => props.columnPageSize ?? DEFAULT_COLUMN_PAGE_SIZE,
);

const getRowId = (item: T): string | undefined => {
  const value = get(item, rowIdKey.value);
  if (value === undefined || value === null) return undefined;
  return String(value);
};

const groupColumn = computed(() =>
  props.columns.find((col) => col.accessorKey === groupByField.value),
);

const dotColor = (color?: string) => uiColorVar(color) ?? NEUTRAL_DOT_COLOR;

const boardColumns = computed<KanbanColumnDef[]>(() => {
  const column = groupColumn.value;
  if (!column) return [];
  return buildKanbanColumns(column, processI18n);
});

const cells = ref<Record<string, BoardCellState>>({});

const fetchColumnPage = (
  columnValue: string,
  offset: number,
  limit: number,
) => {
  const filterKey = `filter_${groupByField.value}` as const;
  const inColumn = `is:${columnValue}`;
  const ownFilter = props.baseQuery[filterKey];
  return $authFetch<ListResponse>(`${props.location}/list`, {
    query: {
      ...props.baseQuery,
      [filterKey]:
        ownFilter === undefined ? inColumn : [ownFilter, inColumn].flat(),
      limit,
      offset,
    },
  });
};

/**
 * The first `count` cards of a column, in as many pages as the list route,
 * which caps their size, takes to answer them.
 */
const readColumn = async (
  columnValue: string,
  count: number,
): Promise<ListResponse> => {
  const results: T[] = [];
  for (;;) {
    const page = await fetchColumnPage(
      columnValue,
      results.length,
      count - results.length,
    );
    results.push(...page.results);
    const isComplete = results.length >= Math.min(count, page.total);
    if (isComplete || page.results.length === 0) return { ...page, results };
  }
};

const instanceId = useId();

const boardColumnsKey = computed(() =>
  boardColumns.value.map((col) => col.value).join(","),
);

/** What the cards are read for: another one starts each column at its first page again. */
const boardKey = computed(() =>
  JSON.stringify([groupByField.value, props.baseQuery, pageSize.value]),
);
let shownKey: string | undefined;

/** The last move of each card not saved or refused yet. */
const pendingMoves = new Map<string, Promise<void>>();
let startedMoves = 0;
/** The cards may show from before a move: they are read again once every move is over. */
let isReadDue = false;

const readBoard = async () => {
  const key = boardKey.value;
  const shown = shownKey === key ? cells.value : {};
  const columns = await Promise.all(
    boardColumns.value.map(async ({ value }) => {
      const cell = shown[value];
      const loaded = cell?.items.length ?? 0;
      const wanted = cell?.loadingMore ? loaded + pageSize.value : loaded;
      const count = Math.max(pageSize.value, wanted);
      return [value, await readColumn(value, count)] as const;
    }),
  );
  return { key, columns: Object.fromEntries(columns) };
};

/** Reads the board, again when a move that began or was under way meanwhile is over. */
const readBoardAroundMoves = async () => {
  for (;;) {
    const movesBefore = startedMoves;
    const wasMoving = pendingMoves.size > 0;
    const board = await readBoard();
    const isOverlapped = wasMoving || startedMoves !== movesBefore;
    if (!isOverlapped) return board;
    if (pendingMoves.size > 0) {
      isReadDue = true;
      return board;
    }
  }
};

defineExpose({ refresh: () => refresh() });

const { data, status, refresh } = await useDmsAsyncData(
  `kanban-${props.componentId}-${props.pageId}-${instanceId}`,
  readBoardAroundMoves,
  {
    watch: [groupByField, boardColumnsKey, () => props.baseQuery, pageSize],
    lazy: true,

    refreshOnPageRefresh: false,
  },
);

watch(groupByField, () => {
  cells.value = {};
});

const isBoardLoading = computed(
  () => data.value === null && status.value !== "error",
);

const isLoadFailed = computed(() => status.value === "error");
const isNothingLoaded = computed(() => Object.keys(cells.value).length === 0);

watch(
  data,
  (next) => {
    if (!next) return;
    shownKey = next.key;
    cells.value = Object.fromEntries(
      Object.entries(next.columns).map(([value, page]) => [
        value,
        {
          items: [...(page?.results ?? [])],
          total: page?.total ?? 0,
          loadingMore: false,
        },
      ]),
    );
  },
  { immediate: true },
);

const shownRows = computed(() =>
  boardColumns.value.flatMap((col) => cells.value[col.value]?.items ?? []),
);
watch(
  [shownRows, isBoardLoading],
  ([rows, loading]) => {
    if (!loading) emit("rows-shown", rows);
  },
  { immediate: true },
);

const loadMore = async (col: KanbanColumnDef) => {
  const cell = cells.value[col.value];
  if (!cell || cell.loadingMore) return;
  cell.loadingMore = true;
  await refresh();
  cell.loadingMore = false;
};

const setColumnItems = (col: KanbanColumnDef, items: T[]) => {
  const cell = cells.value[col.value];
  if (cell) cell.items = items;
  else cells.value[col.value] = { items, total: 0, loadingMore: false };
};

const hasMore = (col: KanbanColumnDef): boolean => {
  const cell = cells.value[col.value];
  return !!cell && cell.items.length < cell.total;
};

const remainingCount = (col: KanbanColumnDef): number => {
  const cell = cells.value[col.value];
  return cell ? Math.max(cell.total - cell.items.length, 0) : 0;
};

const isActionAllowedForItem = (
  action: boolean | RowActionConfig | undefined,
  item: T,
): boolean => {
  const config = normalizeActionConfig(action);
  if (!config.isEnabled) return false;
  if (!config.rule) return true;
  return evaluateRowActionRule(config.rule, item);
};

const isDragEnabled = computed(
  () =>
    (props.draggable ?? true) &&
    normalizeActionConfig(props.editAction).isEnabled === true,
);

const canDragItem = (item: T): boolean =>
  isActionAllowedForItem(props.editAction, item);

const canDeleteItem = (item: T): boolean =>
  isActionAllowedForItem(props.deleteAction, item);

const isItemLocked = (item: T): boolean =>
  isDragEnabled.value && !canDragItem(item);

const persistGroupChange = async (
  itemId: string,
  fieldKey: string,
  rawValue: KanbanColumnDef["rawValue"],
) => {
  const fullItem = await $authFetch<Data>(`${props.location}/get`, {
    query: { id: itemId },
    headers: { [CONTENT_LANGUAGE_HEADER]: "*" },
  });

  const body: Data = {};
  for (const column of props.columns) {
    if (column.accessMode === AccessMode.ReadOnly) continue;
    let value = fullItem[column.accessorKey];
    if (value === undefined) continue;
    const mapper = getDataType(column.type.id)?.beforeStateMapper;
    if (mapper) {
      value = mapper(value, column.type.inputComponent?.options);
    }
    body[column.accessorKey] = value;
  }
  body[fieldKey] = rawValue;

  await $authFetch(`${props.location}/edit`, {
    method: "put",
    query: { id: itemId },
    body,
    headers: { [CONTENT_LANGUAGE_HEADER]: "*" },
  });
};

const applyOptimisticMove = (
  item: T,
  fieldKey: string,
  target: KanbanColumnDef,
) => {
  const previousValue = get(item, fieldKey);
  const source = boardColumns.value.find(
    (col) => col.value === String(previousValue),
  );

  const writableItem: Data = item;
  writableItem[fieldKey] = target.rawValue;
  const targetCell = cells.value[target.value];
  if (targetCell) targetCell.total += 1;
  const sourceCell = source ? cells.value[source.value] : undefined;
  if (sourceCell) sourceCell.total -= 1;
};

const notifyMoveError = (error: Parameters<typeof presentError>[0]) => {
  presentError(
    error,
    tableWriteErrorOptions(
      error,
      t,
      props.columns,
      processI18n,
      "dms.table.kanban.move_error",
    ),
  );
};

const onColumnChange = async (
  target: KanbanColumnDef,
  event: SortableListChange<T>,
) => {
  const added = event.added;
  if (!added) return;

  const item = added.element;
  const itemId = getRowId(item);

  if (!itemId) {
    await refresh();
    return;
  }

  const fieldKey = groupByField.value;
  applyOptimisticMove(item, fieldKey, target);

  const queued: Promise<void> = (pendingMoves.get(itemId) ?? Promise.resolve())
    .catch(() => {})
    .then(() => persistGroupChange(itemId, fieldKey, target.rawValue))
    .finally(() => {
      if (pendingMoves.get(itemId) === queued) pendingMoves.delete(itemId);
    });
  pendingMoves.set(itemId, queued);
  startedMoves += 1;

  try {
    await queued;
    emit("moved", item, target);
    toast.add({
      color: Color.success,
      title: t("dms.table.kanban.move_success", { column: target.label }),
    });
  } catch (error) {
    notifyMoveError(error);
    isReadDue = true;
  }
  if (isReadDue && pendingMoves.size === 0) {
    isReadDue = false;
    await refresh();
  }
};

const customCardProps = (item: T, groupValue: string) => {
  const cardProps = props.cardContext
    ? buildCardProps(item, props.cardContext)
    : undefined;
  return {
    ...props.cardComponent?.options,
    ...cardProps,
    groupValue,
  };
};

const customCardComponent = computed(() =>
  resolveDataComponent(props.cardComponent, resolveDmsComponent),
);

const cardColumns = computed(() =>
  cardFieldColumns(props.columns, props.cardFields, {
    labelKey: props.labelKey,
    rowIdKey: props.rowIdKey ?? DEFAULT_ROW_ID_KEY,
    others: [groupByField.value],
  }),
);

const identity = computed(() => cardIdentity(props.columns, props.labelKey));
const getCardLine = (item: T): string | undefined =>
  readSubline(
    cardSubtitle(item, identity.value, {
      labelKey: props.labelKey,
      rowIdKey: props.rowIdKey ?? DEFAULT_ROW_ID_KEY,
    }),
    { processText, isStringTranslated: false },
  )?.text;

const getCardTitle = (item: T): string => {
  if (props.labelKey) {
    const label = get(item, props.labelKey);
    if (label !== undefined && label !== null && label !== "") {
      return String(label);
    }
  }
  return getRowId(item) ?? "";
};

const { renderField } = useCardFields();
const FieldValue = (fieldProps: { column: TableViewColumn; item: T }) =>
  renderField(fieldProps.column, fieldProps.item);
</script>

<template>
  <div>
    <div
      v-if="boardColumns.length === 0"
      class="text-muted px-4.5 py-8 text-center text-sm"
    >
      {{ t("dms.table.kanban.no_columns") }}
    </div>

    <DmsBlockInlineStatus
      v-if="boardColumns.length > 0 && isLoadFailed"
      state="error"
      class="px-4.5 pt-4"
      :class="{ 'pb-4.5': isNothingLoaded }"
      @retry="refresh()"
    />

    <!-- v2 board: 240px columns on a muted band, inside the table card. -->
    <div
      v-if="boardColumns.length > 0 && !(isLoadFailed && isNothingLoaded)"
      class="flex items-start gap-3 overflow-x-auto px-4.5 pt-4 pb-4.5"
    >
      <div
        v-for="col in boardColumns"
        :key="col.value"
        class="border-default flex w-60 shrink-0 flex-col rounded-(--dms-radius-card) border-(length:--dms-card-border-width) bg-(--dms-bg-muted)/70"
      >
        <div
          class="border-default border-b-thin flex h-10 items-center gap-2 ps-3 pe-2"
        >
          <span
            class="shadow-halo-sm rounded-pill size-2 shrink-0 bg-current"
            :style="{ color: dotColor(col.color) }"
          />
          <span class="text-highlighted text-md truncate font-semibold">
            {{ col.label }}
          </span>
          <USkeleton
            v-if="isBoardLoading && !cells[col.value]"
            :aria-label="t('dms.a11y.loading')"
            aria-hidden="true"
            class="ms-auto h-4.25 w-5 shrink-0 rounded-sm"
          />
          <span
            v-else
            class="bg-elevated text-muted text-2xs font-label ms-auto shrink-0 rounded-sm px-1.5 font-semibold tabular-nums"
          >
            {{ cells[col.value]?.total ?? 0 }}
          </span>
        </div>

        <div
          class="flex flex-col overflow-y-auto p-2"
          :style="{
            maxHeight: cssLength(columnMaxHeight) ?? DEFAULT_COLUMN_MAX_HEIGHT,
          }"
        >
          <div
            v-if="isBoardLoading && !cells[col.value]"
            aria-hidden="true"
            class="flex min-h-16 flex-col gap-2"
          >
            <div
              v-for="n in SKELETON_CARD_COUNT"
              :key="n"
              class="border-default grid gap-2 rounded-(--dms-radius-card) border-(length:--dms-card-border-width) bg-(--dms-surface-card) px-3 pt-2.5 pb-2.75 shadow-(--dms-card-shadow)"
            >
              <div class="-mb-0.5 flex min-h-5 items-center">
                <USkeleton
                  :aria-label="t('dms.a11y.loading')"
                  class="h-2.5 w-10"
                />
              </div>
              <div class="flex h-4.25 items-center">
                <USkeleton
                  :aria-label="t('dms.a11y.loading')"
                  class="h-3 w-3/4"
                />
              </div>
              <div
                v-for="fieldColumn in cardColumns"
                :key="fieldColumn.id"
                class="-mt-0.5 flex h-4.5 items-center"
              >
                <USkeleton
                  :aria-label="t('dms.a11y.loading')"
                  class="h-2.5 w-1/2"
                />
              </div>
            </div>
          </div>

          <SortableList
            v-else
            :list="cells[col.value]?.items ?? []"
            :group="`kanban-${componentId}`"
            :disabled="!isDragEnabled"
            :item-key="getRowId"
            filter=".kanban-card-locked"
            class="flex min-h-16 flex-col gap-2"
            ghost-class="dms-kanban-ghost"
            drag-class="dms-kanban-drag"
            @update:list="(items) => setColumnItems(col, items)"
            @change="(event) => onColumnChange(col, event)"
          >
            <template #item="{ element }">
              <div :class="{ 'kanban-card-locked': !canDragItem(element) }">
                <component
                  :is="customCardComponent"
                  v-if="customCardComponent"
                  :columns="columns"
                  v-bind="customCardProps(element, col.value)"
                  @edit="emit('card-click', element)"
                  @delete="emit('card-delete', element)"
                />
                <!-- v2 card: subtitle line (with its delete or lock), title, fields.
                     Each line shrinks below a long word: a UUID truncates
                     rather than overflowing the card. -->
                <div
                  v-else
                  class="border-default group hover:border-primary/35 grid cursor-pointer gap-2 rounded-(--dms-radius-card) border-(length:--dms-card-border-width) bg-(--dms-surface-card) px-3 pt-2.5 pb-2.75 text-xs shadow-(--dms-card-shadow) transition-colors focus-visible:outline-2 focus-visible:outline-(--dms-accent-line)"
                  tabindex="0"
                  @click="emit('card-click', element)"
                  @keydown.enter.self="emit('card-click', element)"
                >
                  <div
                    v-if="
                      getCardLine(element) ||
                      canDeleteItem(element) ||
                      isItemLocked(element)
                    "
                    class="-mb-0.5 flex min-h-5 items-center gap-2"
                  >
                    <span
                      v-if="getCardLine(element)"
                      class="text-muted font-label min-w-0 truncate text-xs font-medium"
                      :title="getCardLine(element)"
                    >
                      {{ getCardLine(element) }}
                    </span>
                    <UIcon
                      v-if="isItemLocked(element)"
                      name="i-ph-lock-simple"
                      class="text-dimmed ms-auto size-3.25 shrink-0"
                      :aria-label="t('dms.table.kanban.locked')"
                    />
                    <UButton
                      v-else-if="canDeleteItem(element)"
                      icon="i-ph-trash"
                      color="error"
                      variant="ghost"
                      size="xs"
                      square
                      class="-my-1 ms-auto -me-1.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                      :aria-label="t('dms.button.delete')"
                      @click.stop="emit('card-delete', element)"
                    />
                  </div>
                  <p
                    class="text-highlighted text-md min-w-0 truncate leading-tight font-semibold"
                  >
                    {{ getCardTitle(element) }}
                  </p>
                  <div
                    v-for="fieldColumn in cardColumns"
                    :key="fieldColumn.id"
                    class="text-muted -mt-0.5 truncate text-xs"
                  >
                    <FieldValue :column="fieldColumn" :item="element" />
                  </div>
                </div>
              </div>
            </template>
          </SortableList>
        </div>

        <div v-if="hasMore(col)" class="px-2 pb-2">
          <UButton
            :label="
              t('dms.table.kanban.load_more_count', {
                count: remainingCount(col),
              })
            "
            :loading="cells[col.value]?.loadingMore"
            color="neutral"
            variant="ghost"
            size="sm"
            block
            @click="loadMore(col)"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style>
/* SortableJS takes a single class name per state, hence plain CSS here.
   v2 drop target: a dashed, accent-tinted slot where the card will land. */
.dms-kanban-ghost {
  min-height: calc(var(--spacing) * 14.5);
  border: calc(
      max(var(--dms-card-border-width), var(--border-width-thin)) * 1.5
    )
    dashed color-mix(in srgb, var(--ui-primary) 35%, transparent);
  border-radius: var(--dms-radius-card);
  background: color-mix(in srgb, var(--ui-primary) 10%, transparent);
}
.dms-kanban-ghost > * {
  visibility: hidden;
}
/* The card being dragged tilts and lifts on an accent ring, opaque over the
   cards it passes. */
.dms-kanban-drag {
  opacity: 1 !important;
}
.dms-kanban-drag > * {
  transform: rotate(-2deg);
  border-color: var(--ui-primary);
  box-shadow: var(--shadow-lg);
  outline: 1px solid var(--ui-primary);
}
</style>
