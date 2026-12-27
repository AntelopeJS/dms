<script setup lang="ts">
/**
 * The board's own card: a subtitle line with its delete or its lock, the
 * title, then the fields its slot draws.
 */
interface KanbanCardProps {
  title: string;
  subtitle?: string;
  /** Whether the row may not be moved, which a lock says. */
  isLocked: boolean;
  isDeletable: boolean;
}

defineProps<KanbanCardProps>();
const emit = defineEmits<{ open: []; delete: [] }>();

const { t } = useI18n();
</script>

<template>
  <!-- Each line shrinks below a long word: a UUID truncates rather than
       overflowing the card. -->
  <div
    class="border-default group hover:border-primary/35 grid cursor-pointer gap-2 rounded-(--dms-radius-card) border-(length:--dms-card-border-width) bg-(--dms-surface-card) px-3 pt-2.5 pb-2.75 text-xs shadow-(--dms-card-shadow) transition-colors focus-visible:outline-2 focus-visible:outline-(--dms-accent-line)"
    tabindex="0"
    @click="emit('open')"
    @keydown.enter.self="emit('open')"
  >
    <div
      v-if="subtitle || isDeletable || isLocked"
      class="-mb-0.5 flex min-h-5 items-center gap-2"
    >
      <span
        v-if="subtitle"
        class="text-muted font-label min-w-0 truncate text-xs font-medium"
        :title="subtitle"
      >
        {{ subtitle }}
      </span>
      <UIcon
        v-if="isLocked"
        name="i-ph-lock-simple"
        class="text-dimmed ms-auto size-3.25 shrink-0"
        :aria-label="t('dms.table.kanban.locked')"
      />
      <UButton
        v-else-if="isDeletable"
        icon="i-ph-trash"
        color="error"
        variant="ghost"
        size="xs"
        square
        class="-my-1 ms-auto -me-1.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        :aria-label="t('dms.button.delete')"
        @click.stop="emit('delete')"
      />
    </div>
    <p
      class="text-highlighted text-md min-w-0 truncate leading-tight font-semibold"
    >
      {{ title }}
    </p>
    <slot />
  </div>
</template>
