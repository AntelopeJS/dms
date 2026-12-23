<script setup lang="ts">
import { isString } from "../../../../dms-core/app/utils/type-check";
import { computed } from "vue";
import type { KeyValueItem } from "../key-value-list/KeyValueList.vue";
import DmsBlockStatus, {
  type BlockEmptyText,
} from "../../build/components/blocks/BlockStatus.vue";
import { useBlockItems } from "../../build/composables/blocks/useBlockItems";
import { useComposedText } from "../../../../dms-core/app/composables/translation/useComposedText";
import type { DefaultComponentProps } from "../../../../dms-core/app/types/component";
import type { BlockText } from "../../../../dms-core/app/types/composed-text";
import { isComposedText } from "../../../../dms-core/app/utils/composedText";
import type { MoneyUnit } from "../../../../dms-core/app/utils/money";

interface KeyValueListBlockItem extends Omit<
  KeyValueItem,
  "label" | "value" | "detail"
> {
  label: BlockText;
  value?: BlockText | number | null;
  detail?: BlockText;
}

interface KeyValueListBlockProps extends DefaultComponentProps {
  items?: KeyValueListBlockItem[];
  dense?: boolean;
  columns?: number;
  currency?: string;
  /** How `money` values are stored: minor units (cents) unless `"major"`. */
  unit?: MoneyUnit;
  /** Eyebrow title of the card head. */
  title?: string;
  /** Card surface around the list; off when it sits inside a Card block. */
  card?: boolean;
  fetchUrl?: string;
  fetchUrlMethod?: string;
  /** Off, a server render leaves `fetchUrl` to the browser. */
  fetchOnServer?: boolean;
  /** Id of the PeriodSelector the data follows. */
  periodScope?: string;
  /** Topics whose events make the block read `fetchUrl` again. */
  realtimeTopic?: string | string[];
  /** Shown when there is nothing to list. */
  empty?: BlockEmptyText;
  /**
   * Placeholder rows while `fetchUrl` loads: the length it usually answers.
   * Optional. Defaults to 5.
   */
  skeletonCount?: number;
}

const props = withDefaults(defineProps<KeyValueListBlockProps>(), {
  items: () => [],
  dense: false,
  columns: 1,
  title: undefined,
  card: true,
  fetchUrl: undefined,
  fetchUrlMethod: undefined,
  fetchOnServer: true,
  periodScope: undefined,
  realtimeTopic: undefined,
  empty: undefined,

  skeletonCount: 5,
});

const TRANSLATED_TYPES = new Set([undefined, "text", "status", "link"]);

const { processText } = useComposedText();

const { items, isPending, hasError, notFound, refresh, itemAttrs } =
  useBlockItems<KeyValueListBlockItem>({
    items: () => props.items,
    fetchUrl: props.fetchUrl,
    fetchUrlMethod: props.fetchUrlMethod,
    fetchOnServer: props.fetchOnServer,
    periodScope: props.periodScope,
    realtimeTopic: props.realtimeTopic,
    routeParams: () => props.routeParams,
    watchActions: props.watchActions,
    componentId: props.componentId,
  });

function resolveValue(item: KeyValueListBlockItem): KeyValueItem["value"] {
  if (isComposedText(item.value)) return processText(item.value);
  if (isString(item.value) && TRANSLATED_TYPES.has(item.type)) {
    return processText(item.value);
  }
  return item.value;
}

const resolvedItems = computed<KeyValueItem[]>(() =>
  items.value.map((item) => ({
    ...item,
    label: processText(item.label),
    detail: item.detail ? processText(item.detail) : undefined,
    value: resolveValue(item),
  })),
);
const title = computed(() =>
  props.title ? processText(props.title) : undefined,
);
const isEmpty = computed(
  () =>
    !isPending.value &&
    !hasError.value &&
    !notFound.value &&
    resolvedItems.value.length === 0,
);

const listClass = computed(() => (props.card ? "px-4.5 py-2" : undefined));
</script>

<template>
  <component
    :is="props.card ? 'DmsCardPanel' : 'div'"
    v-bind="props.card ? { padded: false, title } : {}"
  >
    <DmsBlockStatus
      v-if="hasError"
      state="error"
      :card="false"
      @retry="refresh()"
    />
    <DmsBlockStatus
      v-else-if="notFound"
      state="not-found"
      :card="false"
      :not-found="notFound"
    />
    <DmsBlockStatus
      v-else-if="isEmpty"
      state="empty"
      :card="false"
      :empty="props.empty"
    />
    <DmsKeyValueList
      v-else
      :class="listClass"
      :items="resolvedItems"
      :dense="props.dense"
      :columns="props.columns"
      :currency="props.currency"
      :unit="props.unit"
      :loading="isPending"
      :item-attrs="itemAttrs"
      :skeleton-count="props.skeletonCount"
    />
  </component>
</template>
