<script setup lang="ts">
import { provide } from "vue";
import { FIXTURE_DATA_KEY } from "../../utils/previewFixturesOnly";

/**
 * Draws its slot as blocks of a mockup's spec on fixtures, when `fixtures` is
 * set: a stored file their values name resolves to no file, with no request.
 */
const { fixtures } = defineProps<{ fixtures: boolean }>();

provide(FIXTURE_DATA_KEY, fixtures);
</script>

<template>
  <slot />
</template>
