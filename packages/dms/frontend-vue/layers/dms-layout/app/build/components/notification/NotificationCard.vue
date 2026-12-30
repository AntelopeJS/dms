<script setup lang="ts">
const emit = defineEmits<{
  click: [];
}>();

const CARD_UI = {
  body: "sm:p-4",
  root: "bg-transparent ring-0 rounded-none",
};
</script>

<template>
  <UCard
    :ui="CARD_UI"
    class="hover:bg-muted/50 focus-visible:outline-primary cursor-pointer transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2"
    role="button"
    :tabindex="0"
    @click="emit('click')"
    @keydown.enter.space.self.prevent="emit('click')"
  >
    <div class="flex items-start gap-3">
      <slot name="icon" />

      <div class="min-w-0 flex-1">
        <slot name="title" />
        <slot name="description" />
      </div>

      <slot name="meta" />
    </div>
  </UCard>
</template>
