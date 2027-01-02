<script setup lang="ts">
import { computed } from "vue";
import type { MockupPageState } from "../../../utils/mockup";
import type { PageCapture } from "../../../utils/mockupCaptures";
import type { FlowFrame } from "../../../utils/mockupFlowLayout";
import { OVERVIEW_FRAME_WIDTH } from "../../../utils/mockupOverview";
import MockupOverviewFrameImage from "../MockupOverviewFrameImage.vue";

/**
 * One step of a flow on the Flows canvas: what the person does above the
 * frame, numbered on the main row and led by its condition on a branch's
 * first step; the picture of the page in its state; the page's title and
 * state under it. A step whose page or state is gone says so where the
 * picture or the state would be. A click picks the step, a double-click opens
 * its page in the editor.
 */
const props = defineProps<{
  frame: FlowFrame;
  /** The page the step is on; none when it is gone. */
  page?: MockupPageState;
  icon?: string;
  capture?: PageCapture;
  isStale: boolean;
  isPicked: boolean;
}>();
const emit = defineEmits<{ pick: []; open: [] }>();

const { t } = useI18n();
const { processI18n } = useTranslation();

const step = computed(() => props.frame.step);
const stateTitle = computed(() => {
  const name = step.value.state;
  if (name === undefined) return undefined;
  const title = props.page?.states?.find((state) => state.name === name)?.title;
  return processI18n(title ?? name);
});

/** Draws the texts at their size on the screen, up to their largest scale: one frame wide. */
const textStyle = (origin: "top" | "bottom") => ({
  width: `calc(${OVERVIEW_FRAME_WIDTH}px / var(--dms-flow-scale, 1))`,
  transform: "scale(var(--dms-flow-scale, 1))",
  transformOrigin: `${origin} left`,
});
</script>

<template>
  <div
    class="dms-flow-step absolute rounded-md outline-none"
    role="button"
    tabindex="0"
    :aria-label="step.text"
    :data-picked="isPicked || undefined"
    :data-missing="step.missing"
    :data-dms-mockup-flow-step="frame.id"
    @mousedown.prevent
    @click="emit('pick')"
    @dblclick="emit('open')"
    @keydown.enter.prevent="emit('open')"
  >
    <div
      class="absolute bottom-full left-0 pb-3 text-base wrap-anywhere"
      :style="textStyle('bottom')"
    >
      <p
        v-if="frame.when"
        class="text-primary font-semibold"
        data-dms-mockup-flow-when
      >
        {{ t("dms.mockup.flows.if", { when: processI18n(frame.when) }) }}
      </p>
      <p class="text-highlighted">
        <span v-if="frame.number" class="font-semibold">
          {{ frame.number }}.
        </span>
        {{ processI18n(step.text) }}
      </p>
    </div>
    <div
      v-if="step.missing === 'page'"
      class="bg-muted text-warning absolute inset-0 grid place-items-center rounded-md"
    >
      <span
        class="flex items-center gap-2 text-base font-medium"
        :style="{ transform: 'scale(var(--dms-flow-scale, 1))' }"
      >
        <UIcon name="i-ph-warning" class="size-5 shrink-0" />
        {{ t("dms.mockup.flows.page_gone", { page: step.page }) }}
      </span>
    </div>
    <MockupOverviewFrameImage
      v-else
      :capture="capture"
      :is-stale="isStale"
      :blocks="[]"
      :icon="icon"
    />
    <div
      class="absolute top-full left-0 pt-3 text-sm"
      :style="textStyle('top')"
    >
      <p class="text-default truncate font-medium">
        {{ page ? page.title : step.page }}
      </p>
      <p
        v-if="step.missing === 'state'"
        class="text-warning flex items-center gap-1 truncate"
      >
        <UIcon name="i-ph-warning" class="size-4 shrink-0" />
        {{ t("dms.mockup.flows.state_gone", { state: step.state ?? "" }) }}
      </p>
      <p v-else-if="stateTitle" class="text-muted truncate">
        {{ t("dms.mockup.flows.state", { state: stateTitle }) }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.dms-flow-step::before {
  content: "";
  position: absolute;
  pointer-events: none;
  border-radius: inherit;
  border-style: solid;
  inset: calc(var(--dms-line) * -1);
  border-width: var(--dms-line);
  border-color: var(--ui-border);
}

.dms-flow-step[data-missing]::before {
  border-style: dashed;
  border-color: var(--ui-warning);
}

.dms-flow-step:hover::before,
.dms-flow-step[data-picked]::before {
  inset: calc(var(--dms-line) * -6);
  border-width: calc(var(--dms-line) * 2);
  border-color: var(--ui-primary);
}

.dms-flow-step:focus-visible::before {
  inset: calc(var(--dms-line) * -6);
  border-width: calc(var(--dms-line) * 4);
  border-color: var(--ui-primary);
}
</style>
