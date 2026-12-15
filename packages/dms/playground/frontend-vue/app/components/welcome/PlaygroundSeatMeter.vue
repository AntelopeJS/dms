<script setup lang="ts">
/**
 * A seat quota of the demo module's welcome page: a count, a status and a bar,
 * drawn on the options its page class gives it. It declares a level and a
 * sample, so the mockup's Components tab draws it as a card of its own.
 */
const props = withDefaults(
  defineProps<{
    title?: string;
    seats?: number;
    limit?: number;
  }>(),
  { title: "Seats", seats: 0, limit: 10 },
);
const { t } = useI18n();
const isNearLimit = computed(() => props.seats >= props.limit * 0.9);
</script>

<template>
  <DmsCardPanel :title="props.title" :count="props.seats">
    <div class="flex flex-col gap-3 text-sm">
      <DmsStatusPill
        :tone="isNearLimit ? 'warning' : 'success'"
        :label="
          t('demo.blocks.seat_meter.usage', {
            used: props.seats,
            limit: props.limit,
          })
        "
      />
      <UProgress :model-value="props.seats" :max="props.limit" size="sm" />
    </div>
  </DmsCardPanel>
</template>
