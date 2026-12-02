<script setup lang="ts">
import { computed, ref, useTemplateRef } from "vue";
import type { TunerRung } from "../../../../utils/designTuner";

/**
 * "Apply to", in the inspector: how far a change reaches, as a segmented
 * choice (this variant, its role, the whole atom), with what the hovered or
 * chosen one reaches in plain words and how many uses of the mockup that is.
 * Hovering or focusing a choice reports it, so the canvas can tint what it
 * would change, until the pointer or the focus leaves the whole control.
 * When some of it is off the canvas, a chip says how much and fits the
 * canvas to it: the canvas never moves on a hover by itself. A choice has
 * no native tooltip: the line under the control already names what it
 * reaches, and a tooltip would cover the chip. An atom with one reach says
 * it without a choice.
 */
const props = withDefaults(
  defineProps<{
    rungs: readonly TunerRung[];
    /** The colour of the role a role choice is of, drawn as a dot beside its name. */
    roleColour?: string;
    /** How many elements the hovered choice would change are off the canvas. */
    offscreen?: number;
  }>(),
  { roleColour: undefined, offscreen: 0 },
);
const rung = defineModel<number>({ required: true });
const emit = defineEmits<{ preview: [index: number | undefined]; fit: [] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system.tuner";

const previewed = ref<number>();
const shown = computed(() => props.rungs[previewed.value ?? rung.value]);

function preview(index: number | undefined): void {
  if (index === previewed.value) return;
  previewed.value = index;
  emit("preview", index);
}

const root = useTemplateRef<HTMLElement>("root");

/** Fits the canvas, the focus back on the choice previewed: the chip goes once nothing is off screen, and the tint stays. */
function fit(): void {
  const index = previewed.value;
  emit("fit");
  const id = index === undefined ? undefined : props.rungs[index]?.id;
  root.value
    ?.querySelector<HTMLElement>(`[data-dms-tuner-rung="${id}"]`)
    ?.focus();
}

function leaveFocus(event: FocusEvent): void {
  const next = event.relatedTarget;
  const control = event.currentTarget;
  if (
    next instanceof Node &&
    control instanceof Node &&
    control.contains(next)
  ) {
    return;
  }
  preview(undefined);
}
</script>

<template>
  <div
    ref="root"
    class="flex flex-col gap-2"
    data-dms-tuner-reach
    @pointerleave="preview(undefined)"
    @focusout="leaveFocus"
  >
    <div class="flex items-baseline justify-between gap-2 text-xs">
      <span
        v-if="rungs.length > 1"
        class="text-muted font-medium"
        aria-hidden="true"
      >
        {{ t(`${K}.apply_to`) }}
      </span>
      <span
        v-else-if="shown"
        class="text-default truncate font-medium"
        data-dms-tuner-reach-summary
      >
        {{ shown.label }}
      </span>
      <span
        v-if="shown?.count !== undefined"
        class="text-muted shrink-0"
        aria-live="polite"
        data-dms-tuner-count
      >
        {{ t(`${K}.uses`, { count: shown.count }, shown.count) }}
      </span>
    </div>
    <template v-if="rungs.length > 1">
      <div
        class="bg-elevated flex gap-0.5 rounded-lg p-0.5"
        role="radiogroup"
        :aria-label="t(`${K}.apply_to`)"
      >
        <button
          v-for="(entry, index) in rungs"
          :key="entry.id"
          type="button"
          role="radio"
          class="focus-visible:ring-primary flex min-w-0 flex-auto items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs whitespace-nowrap transition-colors outline-none focus-visible:ring-2"
          :class="
            index === rung
              ? 'bg-default text-highlighted ring-default font-medium shadow-sm ring-1'
              : 'text-muted hover:text-default'
          "
          :aria-checked="index === rung"
          :data-dms-tuner-rung="entry.id"
          @pointerenter="preview(index)"
          @focus="preview(index)"
          @click="rung = index"
        >
          <span
            v-if="entry.id === 'role' && roleColour"
            class="size-2 shrink-0 rounded-full"
            :style="{ background: roleColour }"
            aria-hidden="true"
          />
          <span class="truncate">{{ entry.short }}</span>
        </button>
      </div>
      <div v-if="shown" class="flex min-h-6 items-center gap-2">
        <p
          class="text-default min-w-0 flex-1 truncate text-xs font-medium"
          aria-live="polite"
          data-dms-tuner-reach-summary
        >
          {{ shown.label }}
        </p>
        <UTooltip v-if="offscreen" :text="t(`${K}.offscreen_hint`)">
          <button
            type="button"
            class="bg-primary/10 text-primary hover:bg-primary/15 focus-visible:ring-primary inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium tabular-nums outline-none focus-visible:ring-2"
            :aria-label="`${t(`${K}.offscreen`, { count: offscreen })} · ${t(`${K}.offscreen_hint`)}`"
            data-dms-tuner-offscreen
            @click="fit"
          >
            <UIcon name="i-ph-arrows-out" class="size-3.5" />
            {{ t(`${K}.offscreen`, { count: offscreen }) }}
          </button>
        </UTooltip>
      </div>
    </template>
  </div>
</template>
