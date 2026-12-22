<script setup lang="ts">
import { computed } from "vue";
import {
  BUILT_STATUS_LOOK,
  BUILT_STATUSES,
  BUILT_TIP_UI,
  type MockupPageBuild,
} from "../../utils/mockupBuilt";

/**
 * How many pages of the mockup a build would create or update, and how many
 * to settle before it, in the top bar of the Overview: the icon and the count
 * of each status, spelled out in the tooltip. The pages that match their
 * built page count only when every page does.
 */
const props = defineProps<{ builds: ReadonlyMap<string, MockupPageBuild> }>();

const { t } = useI18n();

const counts = computed(() => {
  const statuses = [...props.builds.values()].map(({ status }) => status);
  const counted = BUILT_STATUSES.map((status) => ({
    status,
    look: BUILT_STATUS_LOOK[status],
    count: statuses.filter((other) => other === status).length,
  })).filter(({ count }) => count > 0);
  const pending = counted.filter(({ status }) => status !== "matches");
  return pending.length > 0 ? pending : counted;
});
const label = computed(() =>
  counts.value
    .map(({ status, count }) =>
      t(`dms.mockup.built_count_${status}`, { count }, count),
    )
    .join(", "),
);
</script>

<template>
  <UTooltip v-if="counts.length > 0" :text="label" :ui="BUILT_TIP_UI">
    <span
      class="flex items-center gap-2.5 rounded-md px-1.5 text-sm"
      role="img"
      tabindex="0"
      :aria-label="label"
      data-dms-mockup-build-summary
    >
      <span
        v-for="{ status, look, count } in counts"
        :key="status"
        class="flex items-center gap-1 tabular-nums"
        :data-dms-mockup-build-count="status"
      >
        <UIcon :name="look.icon" class="size-3.5" :class="look.text" />
        {{ count }}
      </span>
    </span>
  </UTooltip>
</template>
