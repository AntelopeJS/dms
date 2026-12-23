<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ELAPSED_UNITS } from "../../composables/live/formatElapsed";
import { useUpdatedLabel } from "../../composables/live/useUpdatedLabel";

const props = defineProps<{ at: number | null }>();

const WIDEST_COUNT = 59;

const { t } = useI18n();
const isMounted = ref(false);
onMounted(() => (isMounted.value = true));
const label = useUpdatedLabel(() => props.at);
const widest = computed(() =>
  ELAPSED_UNITS.map((unit) =>
    t(`dms.live.updated_${unit}`, { count: WIDEST_COUNT }, WIDEST_COUNT),
  ),
);
</script>

<template>
  <span class="inline-grid justify-items-end whitespace-nowrap tabular-nums">
    <span
      v-for="text in widest"
      :key="text"
      class="invisible col-start-1 row-start-1"
      aria-hidden="true"
    >
      {{ text }}
    </span>
    <span class="col-start-1 row-start-1">{{ isMounted ? label : "" }}</span>
  </span>
</template>
