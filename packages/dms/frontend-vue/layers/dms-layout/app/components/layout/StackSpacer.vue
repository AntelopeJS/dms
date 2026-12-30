<script lang="ts" setup>
import { cssLength, flexGrow } from "#dms-ui/app/entries/utils/renderSafety";

interface SpacerProps {
  minSize?: string;
  maxSize?: string;
  grow?: number;
}

const props = withDefaults(defineProps<SpacerProps>(), {
  grow: 1,
});
</script>

<template>
  <div
    :style="{
      flexGrow: flexGrow(props.grow),
      flexShrink: 1,
      flexBasis: 'auto',
      minWidth: cssLength(props.minSize),
      maxWidth: cssLength(props.maxSize),
      minHeight: cssLength(props.minSize),
      maxHeight: cssLength(props.maxSize),
    }"
    class="dms-spacer"
  />
</template>

<style>
/* A spacer adds only the free space it takes, never an extra gap: a stack's
   gap would otherwise open on both sides of it, doubling the distance between
   its neighbours whenever there is no free space to fill. */
.dms-vstack > .dms-spacer:not(:first-child) {
  margin-block-start: calc(-1 * var(--dms-stack-gap, 0px));
}
.dms-vstack > .dms-spacer:first-child {
  margin-block-end: calc(-1 * var(--dms-stack-gap, 0px));
}
.dms-hstack > .dms-spacer:not(:first-child) {
  margin-inline-start: calc(-1 * var(--dms-stack-gap, 0px));
}
.dms-hstack > .dms-spacer:first-child {
  margin-inline-end: calc(-1 * var(--dms-stack-gap, 0px));
}
</style>
