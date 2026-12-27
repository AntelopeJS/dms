<script setup lang="ts">
import { computed, provide } from "vue";
import { FORM_CONTROL_NAME_KEY } from "../../composables/form/formControlErrors";

interface RepeaterCellProps {
  /** The name the errors of the cell go under (`lines.0.length`). */
  name: string;
}

const props = defineProps<RepeaterCellProps>();

provide(
  FORM_CONTROL_NAME_KEY,
  computed(() => props.name),
);
</script>

<template>
  <slot />
</template>
