<script lang="ts" setup>
import { computed } from "vue";
import {
  alignmentMap,
  distributionMap,
  STACK_SPACING,
  type StackAlignment,
  type StackDistribution,
} from "../../composables/layout/stack-types";
import { cssLength, flexGrow } from "#dms-ui/app/build/utils/renderSafety";

interface VStackProps {
  alignment?: StackAlignment;
  distribution?: StackDistribution;
  spacing?: string;
  grow?: number;
}

const props = withDefaults(defineProps<VStackProps>(), {
  alignment: "center",
  distribution: "start",
  spacing: STACK_SPACING,
});

const gap = computed(() => cssLength(props.spacing) ?? STACK_SPACING);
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
