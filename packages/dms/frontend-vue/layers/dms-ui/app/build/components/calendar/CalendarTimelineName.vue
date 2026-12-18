<script setup lang="ts">
import { computed } from "vue";
import type {
  CalendarResource,
  CalendarResourceGroup,
} from "../../../types/calendar.generated";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";

/**
 * The name cell of a timeline row, sticky on the left: a resource (its
 * label, its dimmed description, a lock when it is read-only), or a group as a
 * folding header with the number of resources it holds.
 */
interface CalendarTimelineNameProps {
  resource?: CalendarResource;
  group?: CalendarResourceGroup;
  /** The resources the group holds. */
  count?: number;
  folded?: boolean;
}

const props = withDefaults(defineProps<CalendarTimelineNameProps>(), {
  resource: undefined,
  group: undefined,
  count: 0,
  folded: false,
});
const emit = defineEmits<{ toggle: [] }>();

const { t } = useI18n();
const { processText } = useComposedText();

const subject = computed(() => props.group ?? props.resource);
const label = computed(() =>
  subject.value ? processText(subject.value.label) : "",
);
const description = computed(() =>
  subject.value?.description ? processText(subject.value.description) : "",
);
const foldLabel = computed(() =>
  t(
    props.folded
      ? "dms.calendar.timeline.unfold_group"
      : "dms.calendar.timeline.fold_group",
    { name: label.value },
  ),
);
</script>

<template>
  <div
    v-if="props.group"
    class="flex h-full min-w-0 items-center gap-1 px-1"
    data-calendar-group-header
  >
    <UButton
      color="neutral"
      variant="ghost"
      size="xs"
      :icon="props.folded ? 'i-ph-caret-right' : 'i-ph-caret-down'"
      :aria-label="foldLabel"
      :aria-expanded="!props.folded"
      :data-calendar-group-toggle="props.group.id"
      @click.stop="emit('toggle')"
    />
    <span class="text-highlighted min-w-0 truncate text-xs font-semibold">
      {{ label }}
    </span>
    <span
      class="bg-elevated text-muted rounded-pill shrink-0 px-1.5 text-xs tabular-nums"
      data-calendar-group-count
    >
      {{ props.count }}
    </span>
    <span v-if="description" class="text-dimmed min-w-0 truncate text-xs">
      {{ description }}
    </span>
  </div>
  <div v-else class="flex h-full min-w-0 items-center gap-2 px-2">
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="text-highlighted truncate text-sm leading-5 font-medium">
        {{ label }}
      </span>
      <span v-if="description" class="text-dimmed truncate text-xs leading-4">
        {{ description }}
      </span>
    </span>
    <UIcon
      v-if="props.resource?.editable === false"
      name="i-ph-lock-simple"
      class="text-dimmed size-3.5 shrink-0"
      :aria-label="t('dms.calendar.timeline.read_only')"
    />
  </div>
</template>
