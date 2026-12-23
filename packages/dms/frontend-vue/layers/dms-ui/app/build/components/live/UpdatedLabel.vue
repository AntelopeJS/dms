<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import {
  ELAPSED_UNITS,
  type ElapsedUnit,
} from "../../composables/live/formatElapsed";
import { useUpdatedLabel } from "../../composables/live/useUpdatedLabel";
import { usePageToolbar } from "../../composables/page-toolbar/pageToolbarContext";

const props = defineProps<{ at: number | null }>();

const WIDEST_COUNT = 59;

const { t } = useI18n();
const isMounted = ref(false);
onMounted(() => (isMounted.value = true));
const label = useUpdatedLabel(() => props.at);
const extendsOverToolbarSpacer = usePageToolbar() !== null;
const textOf = (unit: ElapsedUnit, count: number) =>
  t(`dms.live.updated_${unit}`, { count }, count);
const reserved = computed(() =>
  extendsOverToolbarSpacer
    ? [textOf("seconds", 0)]
    : ELAPSED_UNITS.map((unit) => textOf(unit, WIDEST_COUNT)),
);
</script>

<template>
  <span class="relative inline-grid whitespace-nowrap tabular-nums">
    <span
      v-for="text in reserved"
      :key="text"
      class="invisible col-start-1 row-start-1"
      aria-hidden="true"
    >
      {{ text }}
    </span>
    <span class="absolute end-0">{{ isMounted ? label : "" }}</span>
  </span>
</template>
