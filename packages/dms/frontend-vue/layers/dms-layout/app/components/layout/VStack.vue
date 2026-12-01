<script lang="ts" setup>
import { computed } from "vue";
import {
  alignmentMap,
  distributionMap,
  type StackAlignment,
  type StackDistribution,
} from "../../composables/layout/stack-types";
import { cssLength, flexGrow } from "#dms-ui/app/entries/utils/renderSafety";

const DEFAULT_SPACING = "8px";

interface VStackProps {
  alignment?: StackAlignment;
  distribution?: StackDistribution;
  spacing?: string;
  grow?: number;
}

const props = withDefaults(defineProps<VStackProps>(), {
  alignment: "center",
  distribution: "start",
});

const gap = computed(() => cssLength(props.spacing) ?? DEFAULT_SPACING);
</script>

<template>
  <div
    :style="{
      display: 'flex',
      flexDirection: 'column',
      alignItems: alignmentMap[props.alignment],
      justifyContent: distributionMap[props.distribution],
      gap,
      '--dms-stack-gap': gap,
      flexGrow: flexGrow(props.grow),
    }"
    class="dms-vstack w-full"
  >
    <slot />
  </div>
</template>
