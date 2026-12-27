<script setup lang="ts">
import { EYEBROW_CLASS } from "#dms-ui/app/entries/utils/eyebrow";
import DmsTableEmpty from "#dms-ui/app/build/components/table/TableEmpty.vue";
import DmsTablePagination from "#dms-ui/app/build/components/table/TablePagination.vue";
import DmsCardGridSkeleton from "#dms-ui/app/build/components/table-view/CardGridSkeleton.vue";
import type { TableViewDisplayContext } from "#dms-ui/app/composables/table-view/types";

type DisplayRow = TableViewDisplayContext["items"][number];
type DisplayValue = DisplayRow[string];

interface ColumnMeta {
  id: string;
  header: string;
  accessorKey: string;
  listable?: boolean;
  type?: { id: string; inputComponent?: { options?: unknown } };
}

interface DisplayContext {
  items: TableViewDisplayContext["items"];
  columns: ColumnMeta[];
  firstPageLoading: boolean;
  pagination: { pageSize: number };
  labelKey?: string;
  rowIdKey: string;
  selection: {
    isSelected: (id: string) => boolean;
    toggle: (id: string, value?: boolean) => void;
  };
  actions: {
    canAdd: boolean;
    canEdit: boolean;
    canDelete: boolean;
    add: () => void;
    edit: (item: DisplayRow) => void;
    delete: (ids: string[]) => void;
    /** The custom row actions a row offers (their `rule` accepted). */
    customFor: (item: DisplayRow) => CustomRowAction[];
    /** Runs a custom row action on a row, as its grid menu entry does. */
    custom: (action: CustomRowAction, item?: DisplayRow) => void;
  };
}

interface CustomRowAction {
  id?: string;
  label: string;
  icon?: string;
}

const props = defineProps<{ context: DisplayContext }>();

const MAX_CARD_FIELDS = 4;
const INITIALS_LENGTH = 2;
const EMPTY_VALUE = "—";

/** Whether a formatter rendered plain text rather than a node. */
function isPlainText(rendered: unknown): rendered is string | number {
  return typeof rendered === "string" || typeof rendered === "number";
}

/** Whether a step of a dotted path landed on a value with fields to read. */
function hasFields(value: DisplayValue): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

const { locale } = useI18n();
const { processI18n } = useTranslation();
const { getDataType } = useDataTypes();

const getValue = (item: DisplayRow, path: string): DisplayValue =>
  path
    .split(".")
    .reduce<DisplayValue>(
      (acc, key) => (hasFields(acc) ? acc[key] : undefined),
      item,
    );

const rowId = (item: DisplayRow): string =>
  String(getValue(item, props.context.rowIdKey) ?? "");

const title = (item: DisplayRow): string => {
  const value = props.context.labelKey
    ? getValue(item, props.context.labelKey)
    : undefined;
  return value !== undefined && value !== null && value !== ""
    ? String(value)
    : rowId(item);
};

const initials = (item: DisplayRow): string =>
  title(item)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, INITIALS_LENGTH)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");

const fieldColumns = computed(() =>
  props.context.columns
    .filter(
      (col) =>
        col.listable !== false &&
        col.accessorKey !== props.context.labelKey &&
        col.accessorKey !== props.context.rowIdKey,
    )
    .slice(0, MAX_CARD_FIELDS),
);

const FieldValue = (fieldProps: {
  column: ColumnMeta;
  item: DisplayRow;
}) => {
  const value = getValue(fieldProps.item, fieldProps.column.accessorKey);
  if (value === null || value === undefined || value === "") {
    return h("span", { class: "text-dimmed" }, EMPTY_VALUE);
  }
  const typeId = fieldProps.column.type?.id;
  const formatter = typeId ? getDataType(typeId)?.formatter : undefined;
  const rendered = formatter
    ? formatter.default(
        value,
        locale.value,
        fieldProps.column.type?.inputComponent?.options,
      )
    : value;
  if (isPlainText(rendered)) {
    return h("span", { class: "truncate" }, String(rendered));
  }
  return rendered;
};

const openItem = (item: DisplayRow) => {
  if (props.context.actions.canEdit) props.context.actions.edit(item);
};
</script>

<template>
  <div>
    <!-- First page on its way: the shared card grid placeholder, its field
         labels sized like this card's. -->
    <DmsCardGridSkeleton
      v-if="context.firstPageLoading"
      :count="context.pagination.pageSize"
      :fields="fieldColumns.length"
      label-class="text-2xs"
    />

    <DmsTableEmpty
      v-else-if="context.items.length === 0"
      :can-add-row="context.actions.canAdd"
    />

    <div
      v-else
      class="grid grid-cols-[repeat(auto-fill,minmax(min(230px,100%),1fr))] gap-3 px-4.5 pt-4 pb-4.5"
    >
      <article
        v-for="item in context.items"
        :key="rowId(item)"
        class="group border-default hover:border-primary/35 @container relative rounded-(--dms-radius-card) border-(length:--dms-card-border-width) bg-(--ui-bg) p-3.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-(--dms-accent-line)"
        :class="{
          'border-primary ring-primary ring': context.selection.isSelected(
            rowId(item),
          ),
          'cursor-pointer': context.actions.canEdit,
        }"
        :tabindex="context.actions.canEdit ? 0 : undefined"
        @click="openItem(item)"
        @keydown.enter.self="openItem(item)"
      >
        <header class="flex items-center gap-2.5">
          <span
            class="grid size-7 shrink-0 place-items-center rounded-md font-label text-2xs font-bold"
            :class="
              context.selection.isSelected(rowId(item))
                ? 'bg-primary/15 text-primary'
                : 'bg-accented text-default'
            "
          >
            {{ initials(item) }}
          </span>
          <div class="min-w-0 flex-1">
            <div
              class="text-highlighted truncate text-md font-semibold"
              :title="title(item)"
            >
              {{ title(item) }}
            </div>
            <div class="text-dimmed truncate font-label text-2xs">
              #{{ rowId(item) }}
            </div>
          </div>
          <UButton
            v-if="context.actions.canDelete"
            icon="i-ph-trash"
            color="error"
            variant="ghost"
            size="xs"
            square
            :aria-label="$t('dms.button.delete')"
            class="shrink-0 opacity-0 transition-opacity group-hover:opacity-100 [@media(hover:none)]:opacity-100"
            @click.stop="context.actions.delete([rowId(item)])"
          />
          <UCheckbox
            :model-value="context.selection.isSelected(rowId(item))"
            :aria-label="title(item)"
            @click.stop
            @update:model-value="
              (value: unknown) =>
                context.selection.toggle(rowId(item), Boolean(value))
            "
          />
        </header>

        <!-- A phone-narrow card stacks its fields: two columns would clip
          every value. -->
        <dl
          class="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 max-sm:@max-[16rem]:grid-cols-1"
        >
          <div v-for="col in fieldColumns" :key="col.id" class="min-w-0">
            <dt
              class="text-dimmed truncate"
              :class="EYEBROW_CLASS"
            >
              {{ processI18n(col.header) }}
            </dt>
            <dd class="text-default mt-0.5 flex min-w-0">
              <FieldValue :column="col" :item="item" />
            </dd>
          </div>
        </dl>

        <footer
          v-if="context.actions.customFor(item).length"
          class="mt-3 flex flex-wrap gap-1.5"
        >
          <UButton
            v-for="action in context.actions.customFor(item)"
            :key="action.id ?? action.label"
            :label="action.label"
            :icon="action.icon"
            color="neutral"
            variant="outline"
            size="xs"
            @click.stop="context.actions.custom(action, item)"
          />
        </footer>
      </article>
    </div>

    <DmsTablePagination />
  </div>
</template>
