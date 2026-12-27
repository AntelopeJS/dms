<script setup lang="ts" generic="T extends Record<string, unknown>">
import { defineComponent, markRaw, type Component } from "vue";
import { get } from "@nuxt/ui/runtime/utils/index.js";
import { isObject, isString } from "#dms-core/app/utils/type-check";
import TablePagination from "../table/TablePagination.vue";
import TableEmpty from "../table/TableEmpty.vue";
import CardGridSkeleton from "./CardGridSkeleton.vue";
import CardAvatar from "./CardAvatar.vue";
import CardRowActions from "./CardRowActions.vue";
import { resolveDataComponent } from "../../utils/dataComponent";
import type { TableViewColumn } from "../../../composables/table-view/types/column";
import type {
  TableViewCardReorder,
  TableViewDisplayContext,
} from "../../../composables/table-view/types/display";
import {
  buildCardProps,
  CARD_GRID_CLASS,
  cardAvatar,
  cardFieldColumns,
  cardGridStyle,
  cardIdentity,
  cardSubtitle,
} from "../../composables/table-view/utils/card";
import { readSubline } from "../../composables/data-types/cellHelpers";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";
import {
  REORDER_HANDLE_CLASS,
  useReorderHandles,
} from "../../composables/table-view/useReorderHandles";
import { useCardFields } from "../../composables/table-view/useCardFields";

export interface CardsDisplayProps<T extends Record<string, unknown>> {
  context: TableViewDisplayContext<T>;
}

const props = defineProps<CardsDisplayProps<T>>();

const { processI18n } = useTranslation();
const { processText } = useComposedText();
const { renderField } = useCardFields();

const rowId = (item: T): string =>
  String(get(item, props.context.rowIdKey) ?? "");

const titleOf = (item: T): string => {
  const label = props.context.labelKey
    ? get(item, props.context.labelKey)
    : undefined;
  return label !== undefined && label !== null && label !== ""
    ? String(label)
    : rowId(item);
};

const identity = computed(() =>
  cardIdentity(props.context.columns, props.context.labelKey),
);

const subtitleOf = (item: T): string | undefined =>
  readSubline(
    cardSubtitle(item, identity.value, {
      labelKey: props.context.labelKey,
      rowIdKey: props.context.rowIdKey,
    }),
    { processText, isStringTranslated: false },
  )?.text;

const isStringList = (
  value: Parameters<typeof isString>[0],
): value is string[] => Array.isArray(value) && value.every(isString);

const optionalString = (value: Parameters<typeof isString>[0]) =>
  isString(value) ? value : undefined;

const nestedObject = (value: Parameters<typeof isString>[0]) =>
  isObject(value) && value !== null ? value : undefined;

/**
 * The `card` option the backend declares, read field by field: what is not of
 * the shape a card option takes is left out.
 */
const card = computed(() => {
  const declared = nestedObject(props.context.options?.card);
  const component = nestedObject(declared?.component);
  const componentName = optionalString(component?.componentName);
  return {
    fields: isStringList(declared?.fields) ? declared.fields : undefined,
    minWidth: optionalString(declared?.minWidth),
    skeletonHeight: optionalString(declared?.skeletonHeight),
    component: componentName
      ? {
          componentName,
          options: nestedObject(component?.options) ?? {},
        }
      : undefined,
  };
});

const cardComponent = computed(() =>
  resolveDataComponent(card.value.component, resolveDmsComponent),
);

const fieldColumns = computed<TableViewColumn[]>(() =>
  cardFieldColumns(props.context.columns, card.value.fields, {
    labelKey: props.context.labelKey,
    rowIdKey: props.context.rowIdKey,
  }),
);

const FieldValue = (fieldProps: { column: TableViewColumn; item: T }) =>
  renderField(fieldProps.column, fieldProps.item);

const openItem = (item: T) => props.context.actions.open(item);

const rowActionsComponents = new Map<string, Component>();
const rowActionsFor = (id: string): Component => {
  let component = rowActionsComponents.get(id);
  if (!component) {
    component = markRaw(
      defineComponent({
        name: "CardRowActionsOf",
        render: () =>
          h(CardRowActions<T>, {
            table: props.context.table,
            rowId: id,
          }),
      }),
    );
    rowActionsComponents.set(id, component);
  }
  return component;
};

const { draggedIndex, dropSide, handleFor, drop, dragOver } = useReorderHandles(
  {
    reorder: () => props.context.reorder,
    ids: () => props.context.items.map(rowId),
  },
);

const cardReorder = (index: number): TableViewCardReorder | undefined =>
  props.context.reorder
    ? {
        enabled: props.context.reorder.enabled,
        dragging: draggedIndex.value === index,
        handle: handleFor(index),
      }
    : undefined;
</script>

<template>
  <div>
    <!-- v2 cards display: an auto-fit grid inside the table card, sharing
         its selection and its pagination footer. -->
    <CardGridSkeleton
      v-if="props.context.firstPageLoading"
      :count="props.context.pagination.pageSize"
      :fields="fieldColumns.length"
      :min-width="card?.minWidth"
      :card-height="card?.skeletonHeight"
    />

    <TableEmpty
      v-else-if="props.context.items.length === 0"
      :can-add-row="props.context.actions.canAdd"
    />

    <!-- A custom card loads lazily, and so may the components it draws (a
         record card, a pill): the skeleton stays until every one of them is
         there, rather than an empty grid lifting the footer for a beat. A
         server render and a hydration draw the cards at once. -->
    <Suspense v-else-if="cardComponent">
      <div
        :class="CARD_GRID_CLASS"
        :style="cardGridStyle(card?.minWidth, props.context.items.length)"
      >
        <!-- A wrapper out of the grid's layout, catching the drop on the
             card whatever its root element. -->
        <div
          v-for="(item, index) in props.context.items"
          :key="rowId(item)"
          class="contents"
          data-reorder-item
          :data-reorder-drop="dropSide(index)"
          @dragover="dragOver(index, $event)"
          @drop="drop(index, $event)"
        >
          <component
            :is="cardComponent"
            v-bind="{
              ...(card?.component?.options ?? {}),
              ...buildCardProps(item, props.context),
              reorder: cardReorder(index),
              rowActions: rowActionsFor(rowId(item)),
            }"
          />
        </div>
      </div>
      <template #fallback>
        <CardGridSkeleton
          :count="props.context.pagination.pageSize"
          :fields="fieldColumns.length"
          :min-width="card?.minWidth"
          :card-height="card?.skeletonHeight"
        />
      </template>
    </Suspense>

    <div
      v-else
      :class="CARD_GRID_CLASS"
      :style="cardGridStyle(card?.minWidth, props.context.items.length)"
    >
      <article
        v-for="(item, index) in props.context.items"
        :key="rowId(item)"
        class="group border-default hover:border-primary/35 @container cursor-pointer rounded-(--dms-radius-card) border-(length:--dms-card-border-width) bg-(--ui-bg) p-3.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-(--dms-accent-line)"
        :class="{
          'border-primary ring-primary ring':
            props.context.selection.isSelected(rowId(item)),
          'opacity-50': draggedIndex === index,
        }"
        tabindex="0"
        data-reorder-item
        :data-reorder-drop="dropSide(index)"
        @click="openItem(item)"
        @keydown.enter.self="openItem(item)"
        @dragover="dragOver(index, $event)"
        @drop="drop(index, $event)"
      >
        <header class="flex items-center gap-2.5">
          <UButton
            v-if="props.context.reorder"
            color="neutral"
            variant="ghost"
            v-bind="handleFor(index)"
            :class="[
              '-ms-1.5',
              REORDER_HANDLE_CLASS,
              'p-0 hover:bg-transparent',
            ]"
          >
            <UIcon name="i-ph-dots-six-vertical" />
          </UButton>
          <CardAvatar
            :avatar="cardAvatar(item, identity)"
            :storage="identity.storage"
            :label="titleOf(item)"
          />
          <div class="min-w-0 flex-1">
            <div
              class="text-highlighted text-md truncate font-semibold"
              :title="titleOf(item)"
            >
              {{ titleOf(item) }}
            </div>
            <div
              v-if="subtitleOf(item)"
              class="text-dimmed text-2xs font-label truncate"
              :title="subtitleOf(item)"
            >
              {{ subtitleOf(item) }}
            </div>
          </div>
          <UCheckbox
            :model-value="props.context.selection.isSelected(rowId(item))"
            :aria-label="titleOf(item)"
            @click.stop
            @update:model-value="
              props.context.selection.toggle(rowId(item), !!$event)
            "
          />
          <CardRowActions
            :table="props.context.table"
            :row-id="rowId(item)"
            class="-me-1.5"
          />
        </header>

        <!-- A phone-narrow card stacks its fields: two columns would clip
          every value. -->
        <dl
          class="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 max-sm:@max-[16rem]:grid-cols-1"
        >
          <div v-for="column in fieldColumns" :key="column.id" class="min-w-0">
            <DmsEyebrowLabel
              as="dt"
              truncate
              :label="processI18n(column.header)"
            />
            <dd class="text-default mt-0.5 flex min-w-0">
              <FieldValue :column="column" :item="item" />
            </dd>
          </div>
        </dl>
      </article>
    </div>

    <TablePagination />
  </div>
</template>

<style>
article[data-reorder-drop],
.contents[data-reorder-drop] > * {
  outline: 2px dashed var(--ui-primary);
  outline-offset: 3px;
}
</style>
