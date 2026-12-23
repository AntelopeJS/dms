<script setup lang="ts">
import { computed } from "vue";
import { useMockupBuiltText } from "../../composables/block-preview/useMockupBuiltText";
import {
  BUILT_STATUS_LOOK,
  BUILT_TIP_UI,
  type MockupPageBuild,
} from "../../utils/mockupBuilt";

/**
 * The build status of a page beside its title: the status's icon in its
 * colour, its label and what the build does with the page in the tooltip.
 * Nothing shows without a status.
 */
const props = defineProps<{ build?: MockupPageBuild }>();

const { tipOf } = useMockupBuiltText();

const shown = computed(
  () =>
    props.build && {
      status: props.build.status,
      look: BUILT_STATUS_LOOK[props.build.status],
      tip: tipOf(props.build),
    },
);
</script>

<template>
  <UTooltip v-if="shown" :text="shown.tip" :ui="BUILT_TIP_UI">
    <span
      class="inline-flex shrink-0"
      :class="shown.look.text"
      role="img"
      :aria-label="shown.tip"
      :data-dms-mockup-page-built="shown.status"
    >
      <UIcon :name="shown.look.icon" class="size-3.5" />
    </span>
  </UTooltip>
</template>
