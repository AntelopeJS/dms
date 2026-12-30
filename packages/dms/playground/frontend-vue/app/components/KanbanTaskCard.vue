<script setup lang="ts">
import type { TableViewCardProps } from "#dms-ui/app/composables/table-view/types";

const START_ACTION_ID = "start";

const props = defineProps<TableViewCardProps>();

const { formatDate, formatPrice } = useRegionalFormat();

const PRIORITY_COLORS = new Map<string, string>([
  ["low", "neutral"],
  ["medium", "warning"],
  ["high", "error"],
]);

const startAction = computed(() =>
  props.actions
    .customFor(props.row)
    .find((action) => action.id === START_ACTION_ID),
);

const priority = computed(() => String(props.row.priority ?? ""));

const priorityColor = computed(
  () => PRIORITY_COLORS.get(priority.value) ?? "neutral",
);
const completion = computed(() =>
  Math.round(Number(props.row.completion_percentage ?? 0) * 100),
);

const dueDate = computed(
  () =>
    formatDate(props.row.due_date || undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    }) ?? undefined,
);

const price = computed(() => {
  const raw = props.row.price;
  if (raw === undefined || raw === null) return undefined;
  return String(formatPrice(Number(raw)));
});
</script>

<template>
  <div
    class="border-default bg-(--dms-surface-card) hover:border-primary group cursor-pointer rounded-(--dms-radius-card) border-(length:--dms-card-border-width) p-3 transition-colors"
    :class="{ 'border-primary ring-primary ring': selected }"
    @click="open()"
  >
    <div class="flex items-start justify-between gap-2">
      <p class="truncate text-sm font-semibold">{{ row.name }}</p>
      <UBadge
        v-if="priority"
        :color="priorityColor"
        variant="subtle"
        size="sm"
        class="shrink-0 capitalize"
      >
        {{ priority }}
      </UBadge>
    </div>

    <p class="text-primary mt-1 truncate text-xs">{{ row.email }}</p>

    <div class="text-muted mt-2 flex items-center gap-3 text-xs">
      <span v-if="dueDate" class="inline-flex items-center gap-1">
        <UIcon name="i-ph-calendar" class="size-3.5" />
        {{ dueDate }}
      </span>
      <span v-if="price">{{ price }}</span>
    </div>

    <div class="mt-2 flex items-center gap-2">
      <UProgress :model-value="completion" size="sm" class="grow" />
      <span class="text-muted text-xs">{{ completion }}%</span>
    </div>

    <div class="mt-2 flex items-center justify-between">
      <UCheckbox
        :model-value="selected"
        :aria-label="String(row.name ?? rowId)"
        @click.stop
        @update:model-value="(value: unknown) => select(Boolean(value))"
      />
      <UButton
        v-if="startAction"
        :label="startAction.label"
        :icon="startAction.icon"
        color="primary"
        variant="soft"
        size="xs"
        class="ml-auto mr-1"
        @click.stop="actions.custom(startAction, row)"
      />
      <UButton
        v-if="actions.canDeleteRow(row)"
        icon="i-ph-trash"
        color="error"
        variant="ghost"
        size="xs"
        square
        :aria-label="$t('dms.button.delete')"
        class="opacity-0 transition-opacity group-hover:opacity-100"
        @click.stop="actions.delete([rowId])"
      />
    </div>
  </div>
</template>
