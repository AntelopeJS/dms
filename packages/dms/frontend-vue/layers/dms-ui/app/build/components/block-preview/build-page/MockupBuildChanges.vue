<script setup lang="ts">
import { useMockupBuildText } from "../../../composables/block-preview/useMockupBuildText";
import {
  BUILD_CHANGE_LOOK,
  type BuildPlanChange,
} from "../../../utils/mockupBuildPlan";

defineProps<{
  changes: readonly BuildPlanChange[];
  highlighted?: number;
  /** Whether the image of the app's page is there, or on its way, to show a block removed on. */
  hasBefore: boolean;
}>();

const emit = defineEmits<{ pick: [index: number]; point: [index?: number] }>();

const PREFIX = "dms.mockup.build_page";

const { t } = useI18n();
const { nameOf } = useMockupBuildText();
</script>

<template>
  <ul
    class="border-default bg-default divide-default divide-y-thin border-thin overflow-hidden rounded-lg"
    :aria-label="t(`${PREFIX}.changes`)"
  >
    <li v-for="(change, index) in changes" :key="index">
      <DmsRowButton
        class="px-3 py-2 text-sm"
        :class="{ 'bg-elevated': highlighted === index }"
        :disabled="change.kind === 'removed' && !hasBefore"
        :data-dms-mockup-build-change="change.kind"
        @click="emit('pick', index)"
        @pointerenter="emit('point', index)"
        @pointerleave="emit('point')"
        @focus="emit('point', index)"
        @blur="emit('point')"
      >
        <span
          class="flex w-24 shrink-0 items-center gap-1.5 font-medium"
          :class="BUILD_CHANGE_LOOK[change.kind].text"
        >
          <UIcon
            :name="BUILD_CHANGE_LOOK[change.kind].icon"
            class="size-3.5 shrink-0"
          />
          {{ t(`${PREFIX}.${change.kind}`) }}
        </span>
        <span class="min-w-0 flex-1 truncate">
          <span class="text-highlighted">{{ nameOf(change) }}</span>
          <span
            v-if="'type' in change && change.type"
            class="text-muted ms-1.5"
          >
            {{ change.type }}
          </span>
        </span>
        <span class="text-muted flex shrink-0 items-center gap-1 text-xs">
          <span class="hidden @lg/detail:inline">
            {{
              t(
                `${PREFIX}.${change.kind === "removed" ? "locate_removed" : "open_studio"}`,
              )
            }}
          </span>
          <UIcon name="i-ph-caret-right" class="size-3.5" />
        </span>
      </DmsRowButton>
    </li>
  </ul>
</template>
