<script setup lang="ts">
import { computed } from "vue";
import type { TopListItem } from "../../../composables/chart/types";
import { useComposedText } from "../../../../../dms-core/app/composables/translation/useComposedText";

import { safeLinkTarget } from "../../../build/utils/link";

interface Props {
  item: TopListItem;
  showRank: boolean;
  rankLabel: string;
  /** Classes of the 26px rank tile (solid fill for the top N, ring otherwise). */
  rankClass: string;
  hasAnyIcon: boolean;
  showSparkline: boolean;
  sparklineAccent: string;
  showDelta: boolean;
  invert?: boolean;
  formattedValue: string;
  /** Width of the proportion bar in %, or null to hide it. */
  barPercent?: number | null;
  barClass?: string;
}

const props = withDefaults(defineProps<Props>(), {
  barPercent: null,
  barClass: "",
});

const PERCENT_UNIT = "%";

const { processText } = useComposedText();

const titleDisplay = computed(() => processText(props.item.title));
const descriptionDisplay = computed(() =>
  props.item.description ? processText(props.item.description) : "",
);

const hasSparklineData = computed(
  () => (props.item.sparkline?.length ?? 0) > 0,
);
const deltaForBadge = computed(() => props.item.delta ?? null);
const link = computed(() => safeLinkTarget(props.item.to));
const barStyle = computed(() => ({
  width: `${props.barPercent ?? 0}${PERCENT_UNIT}`,
}));
</script>

<template>
  <li
    class="relative col-[1/-1] grid grid-cols-subgrid items-center transition-colors hover:bg-(--ui-bg-elevated)/60"
    :class="[
      item.to ? 'cursor-pointer' : '',
      barPercent === null ? 'h-14' : 'h-15',
    ]"
  >
    <DmsAutoLink
      v-if="link"
      :to="link"
      class="absolute inset-0 z-10"
      :aria-label="titleDisplay"
    />
    <span aria-hidden="true" />
    <span
      v-if="showRank"
      class="text-2xs font-label grid size-6.5 place-items-center rounded-(--dms-icon-well-radius-sm) font-bold tabular-nums"
      :class="rankClass"
    >
      {{ rankLabel }}
    </span>
    <template v-if="hasAnyIcon">
      <!-- The icon column only exists on a card 22rem wide or more
           (TopListCard container query). -->
      <UAvatar
        v-if="item.avatar"
        :src="item.avatar.src"
        :alt="item.avatar.alt"
        size="sm"
        class="hidden @[22rem]:inline-flex"
      />
      <span
        v-else-if="item.icon"
        class="text-muted hidden size-6.5 place-items-center rounded-(--dms-icon-well-radius-sm) bg-(--ui-bg-elevated) @[22rem]:grid"
      >
        <UIcon :name="item.icon" class="size-3.75" :aria-hidden="true" />
      </span>
      <span v-else class="hidden @[22rem]:block" aria-hidden="true" />
    </template>
    <div class="min-w-0">
      <p class="text-highlighted text-md truncate leading-snug font-semibold">
        {{ titleDisplay }}
      </p>
      <p v-if="item.description" class="text-dimmed truncate text-xs">
        {{ descriptionDisplay }}
      </p>
      <div
        v-if="barPercent !== null"
        class="rounded-pill mt-1.5 h-0.75 overflow-hidden bg-(--ui-bg-elevated)"
      >
        <div class="rounded-pill h-full" :class="barClass" :style="barStyle" />
      </div>
    </div>
    <span
      class="text-toned text-md font-label justify-self-end whitespace-nowrap tabular-nums"
    >
      {{ formattedValue }}
    </span>
    <!-- Sparkline column from 28rem of card width (container query). -->
    <div v-if="showSparkline" class="hidden h-6 w-16 @[28rem]:block">
      <DmsSparklineChart
        v-if="hasSparklineData"
        :values="item.sparkline ?? []"
        :accent="sparklineAccent"
        :aria-label="titleDisplay"
        area="flat"
      />
    </div>
    <DmsTrendBadge
      v-if="showDelta"
      :delta="deltaForBadge"
      :invert="invert"
      variant="text"
      class="justify-self-end"
    />
    <span aria-hidden="true" />
  </li>
</template>
