<script setup lang="ts">
import { computed } from "vue";
import { highlightSegments } from "../../../../utils/componentsOutline";

/**
 * One row of the Components outline, 32 pixels tall: its icon, its name on
 * one line with the searched part highlighted and the whole name as its
 * tooltip, and for a composition how many places use it, an unused one set
 * apart and a broken one marked with a warning. A click selects it, a
 * double click asks for it in Focus.
 */
const props = defineProps<{
  id: string;
  label: string;
  icon: string;
  /** The search text. */
  text: string;
  isSelected: boolean;
  /** Its depth in the outline's tree, from 1. */
  level: number;
  /** How many places use it: a composition's row only. */
  used?: number;
  isInvalid?: boolean;
}>();
const emit = defineEmits<{ select: [id: string]; focus: [id: string] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const segments = computed(() => highlightSegments(props.label, props.text));
</script>

<template>
  <li role="none">
    <button
      type="button"
      role="treeitem"
      tabindex="-1"
      class="group/row focus-visible:ring-primary flex h-8 w-full min-w-0 items-center gap-2 rounded-md px-2.5 text-start text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-inset"
      :class="
        props.isSelected
          ? 'bg-primary/10 text-highlighted font-medium'
          : 'text-toned hover:bg-elevated hover:text-highlighted'
      "
      :aria-selected="props.isSelected"
      :aria-level="props.level"
      :title="props.label"
      data-dms-outline-row
      :data-dms-outline-item="props.id"
      @click="emit('select', props.id)"
      @dblclick="emit('focus', props.id)"
    >
      <UIcon
        :name="props.isInvalid ? 'i-ph-warning-circle' : props.icon"
        class="size-4 shrink-0"
        :class="
          props.isInvalid
            ? 'text-warning'
            : props.isSelected
              ? 'text-primary'
              : 'text-muted group-hover/row:text-toned'
        "
      />
      <span class="min-w-0 flex-1 truncate" data-dms-outline-name>
        <template v-for="(segment, at) in segments" :key="at">
          <mark
            v-if="segment.isMatch"
            class="bg-primary/15 text-highlighted rounded-[3px]"
          >
            {{ segment.text }}
          </mark>
          <span v-else>{{ segment.text }}</span>
        </template>
      </span>
      <span
        v-if="props.used !== undefined && !props.isInvalid"
        class="shrink-0 rounded-full px-1.5 text-[11px] leading-5 tabular-nums"
        :class="
          props.used
            ? 'bg-elevated text-muted'
            : 'text-dimmed border-default border border-dashed'
        "
        :title="t(`${K}.composition_used`, { count: props.used }, props.used)"
        data-dms-outline-count
        :data-unused="props.used === 0 || undefined"
      >
        {{ props.used }}
      </span>
    </button>
  </li>
</template>
