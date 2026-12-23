<script setup lang="ts">
import { pageLink } from "../../build/composables/page/pageUrlValues";
import { DMS_CARD } from "../../build/atoms/card";
import { atomTheme } from "../../build/atoms/themeOverride";
import { atomMarker } from "../../build/atoms/marker";
import { gridColumnsTemplate } from "../grid/columns";
import {
  useCategoryNavCards,
  usePreviewEntryVeil,
} from "#dms-ui/app/entries/composables/navigation/useCategoryNavCards";
import { computed } from "vue";
import DmsPermissionVeil from "../../build/components/permission/PermissionVeil.vue";
import DmsBlockStatus, {
  type BlockEmptyText,
} from "../../build/components/blocks/BlockStatus.vue";
import { useBlockItems } from "../../build/composables/blocks/useBlockItems";
import type { IconWellTone } from "../icon-well/IconWell.vue";
import type { Tone } from "#dms-core/app/types/tone";
import { useComposedText } from "../../../../dms-core/app/composables/translation/useComposedText";
import type { DefaultComponentProps } from "../../../../dms-core/app/types/component";
import type { BlockText } from "../../../../dms-core/app/types/composed-text";

interface NavCardGridItem {
  id?: string;
  title: BlockText;
  description?: BlockText;
  icon: string;
  iconTone?: IconWellTone;
  to: string;
  state?: BlockText;
  stateTone?: Tone;
  tag?: BlockText;
  readout?: BlockText[];
  /** The page's navigation badge (a category's cards), in the top corner. */
  badge?: string;
  badgeTone?: Tone;
}

interface NavCardGridBlockProps extends DefaultComponentProps {
  items?: NavCardGridItem[];
  /**
   * Full id of a category: a card per page of it the viewer can open, with
   * its navigation badge, in place of `items` and `fetchUrl`.
   */
  categoryId?: string;
  /** Columns on wide screens (1–4); fewer on narrow ones. */
  columns?: number;
  /** Section title above the grid. */
  title?: string;
  description?: string;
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
   * Placeholder cards while `fetchUrl` loads: the length it usually answers.
   * Optional. Defaults to `columns` (one row), or 3.
   */
  skeletonCount?: number;
}

const props = withDefaults(defineProps<NavCardGridBlockProps>(), {
  items: () => [],
  categoryId: undefined,
  columns: 3,
  title: undefined,
  description: undefined,
  fetchUrl: undefined,
  fetchUrlMethod: undefined,
  fetchOnServer: true,
  periodScope: undefined,
  realtimeTopic: undefined,
  empty: undefined,
  skeletonCount: undefined,
});

const MAX_COLUMNS = 4;

const MIN_CARD_WIDTH = "16rem";
const CARD_GAP = "0.75rem";

const { processI18n } = useTranslation();
const { processText } = useComposedText();

const { cards: categoryCards } = useCategoryNavCards(() => props.categoryId);
const veil = usePreviewEntryVeil();

const {
  items: blockItems,
  isPending,
  hasError,
  notFound,
  refresh,
  itemAttrs,
} = useBlockItems<NavCardGridItem>({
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

const columnCount = computed(() =>
  Math.min(MAX_COLUMNS, Math.max(1, Math.round(props.columns))),
);
const placeholders = computed(() => props.skeletonCount ?? columnCount.value);

const gridStyle = computed(() => ({
  gridTemplateColumns: gridColumnsTemplate(
    columnCount.value,
    CARD_GAP,
    MIN_CARD_WIDTH,
  ),
}));

const items = computed<NavCardGridItem[]>(() =>
  props.categoryId ? categoryCards.value : blockItems.value,
);

const cards = computed(() =>
  items.value.map((item, index) => ({
    ...item,
    key: item.id ?? `${index}-${item.to}`,
    title: processText(item.title),
    description: item.description ? processText(item.description) : undefined,
    state: item.state ? processText(item.state) : undefined,
    tag: item.tag ? processText(item.tag) : undefined,
    readout: item.readout?.map((line) => processText(line)),
  })),
);

const hasStates = computed(() => cards.value.some((card) => !!card.state));

const isLeftOut = computed(
  () => !!props.categoryId && !props.empty && cards.value.length === 0,
);

const { t } = useI18n();

const cardUi = atomTheme("card", DMS_CARD)();
</script>

<template>
  <section v-if="!isLeftOut">
    <DmsSectionHeader
      v-if="props.title || props.description"
      class="mb-3"
      :title="props.title ? processI18n(props.title) : undefined"
      :description="
        props.description ? processI18n(props.description) : undefined
      "
    />
    <DmsBlockStatus v-if="hasError" state="error" @retry="refresh()" />
    <DmsBlockStatus
      v-else-if="notFound"
      state="not-found"
      :not-found="notFound"
    />
    <DmsBlockStatus
      v-else-if="!isPending && cards.length === 0"
      state="empty"
      :empty="props.empty"
    />
    <div
      v-else
      class="grid gap-3"
      :style="gridStyle"
      :aria-busy="isPending || undefined"
    >
      <template v-if="isPending">
        <!-- The loaded card's shape at its boxes: the head (36px), a two-line
             description (39px) and the live state line (17px) a fetched card
             closes on, in the tighter rhythm such cards run. -->
        <div
          v-for="index in placeholders"
          :key="index"
          :class="cardUi.root({ class: 'flex flex-col gap-2.5 p-4.5' })"
          v-bind="atomMarker({ card: 'default' })"
        >
          <div class="flex items-center gap-3">
            <USkeleton
              :aria-label="t('dms.a11y.loading')"
              class="size-9 rounded-lg"
            />
            <USkeleton :aria-label="t('dms.a11y.loading')" class="h-3.5 w-28" />
          </div>
          <div class="grid h-9.75 content-center gap-2">
            <USkeleton :aria-label="t('dms.a11y.loading')" class="h-3 w-4/5" />
            <USkeleton :aria-label="t('dms.a11y.loading')" class="h-3 w-3/5" />
          </div>
          <USkeleton
            :aria-label="t('dms.a11y.loading')"
            class="my-0.75 h-3 w-28"
          />
        </div>
      </template>
      <template v-else>
        <!-- A card leading to a page carries the role preview's veil, like
             the page's entry in the navigation. -->
        <DmsPermissionVeil
          v-for="(card, index) in cards"
          :key="card.key"
          :state="props.categoryId && card.id ? veil.state(card.id) : null"
          :label="card.id ? veil.label(card.id) : ''"
          :detail="card.id ? veil.detail(card.id) : undefined"
          :persistent="veil.isActive.value"
        >
          <DmsNavCard
            class="h-full"
            :to="pageLink(card.to)"
            :icon="card.icon"
            :icon-tone="card.iconTone"
            :title="card.title"
            :description="card.description"
            :state="card.state"
            :state-tone="card.stateTone"
            :tag="card.tag"
            :badge="card.badge"
            :badge-tone="card.badgeTone"
            :readout="card.readout"
            :class="hasStates && 'gap-2.5'"
            v-bind="props.categoryId ? undefined : itemAttrs(index)"
          />
        </DmsPermissionVeil>
      </template>
    </div>
  </section>
</template>
