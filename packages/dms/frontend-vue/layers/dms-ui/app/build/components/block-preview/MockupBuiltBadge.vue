<script setup lang="ts">
import { computed } from "vue";
import {
  builtDifferenceKey,
  type MockupBuiltRelation,
} from "../../utils/mockupBuilt";

/**
 * The warning that a mockup page differs from the page the app built: it
 * shows when the mockup changed or extended the page, or when the built page
 * changed since, and its tooltip says which, or both. Nothing shows on a page
 * that does not differ, or relates to no built page (no `relation`).
 */
const props = defineProps<{
  relation?: MockupBuiltRelation;
  /** Writes "Differs from the built page" beside the icon. */
  hasLabel?: boolean;
}>();

const { t } = useI18n();

const cause = computed(() => builtDifferenceKey(props.relation));
const causeText = computed(() =>
  cause.value === undefined ? "" : t(`dms.mockup.${cause.value}`),
);
</script>

<template>
  <UTooltip v-if="cause" :text="causeText">
    <span
      class="text-warning inline-flex shrink-0 items-center gap-1"
      role="img"
      tabindex="0"
      :aria-label="causeText"
      :title="causeText"
      :data-dms-mockup-built-differs="cause"
    >
      <UIcon name="i-ph-warning-circle" class="size-4 shrink-0" />
      <span v-if="hasLabel" class="text-highlighted">
        {{ t("dms.mockup.built_differs") }}
      </span>
    </span>
  </UTooltip>
</template>
