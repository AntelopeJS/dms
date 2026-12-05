<script setup lang="ts">
import { type Slot, computed } from "vue";
import {
  EXTERNAL_LINK_ATTRIBUTES,
  linkKind,
  safeLinkTarget,
} from "../../build/utils/link";

interface AutoLinkProps {
  /** Route path, `#anchor` or absolute URL. */
  to: string;
}

interface AutoLinkSlots {
  default?: () => ReturnType<Slot>;
}

const props = defineProps<AutoLinkProps>();
defineSlots<AutoLinkSlots>();

const target = computed(() => safeLinkTarget(props.to));
const kind = computed(() => target.value && linkKind(target.value));
</script>

<template>
  <DmsLink v-if="kind === 'internal'" :to="target"><slot /></DmsLink>
  <ULink
    v-else
    raw
    external
    :to="target"
    v-bind="kind === 'external' ? EXTERNAL_LINK_ATTRIBUTES : {}"
  >
    <slot />
  </ULink>
</template>
