<script setup lang="ts">
import { useNow } from "@vueuse/core";
import { computed } from "vue";
import { useCopyFeedback } from "../../../composables/clipboard/useCopyFeedback";
import { useAssistantActions } from "../../../composables/block-preview/useAssistantActions";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import {
  buildNewsAge,
  isBuildSilent,
  isBuildUntaken,
  isPageOver,
  type MockupBuildPage,
  type MockupBuildRun,
  type MockupBuildState,
} from "../../../utils/mockupBuildRun";
import MockupBuildChanges from "./MockupBuildChanges.vue";

/**
 * A build started in the Studio, as the agent reports it: how far each page
 * is, the error of one that failed, which can be run again alone, and when
 * the last news came, so an agent that stopped shows. Without an assistant
 * it gives the prompt that has the user's own agent take the build, until
 * that agent reports, and again once it goes silent.
 */
const props = defineProps<{
  workbench: MockupWorkbench;
  run: MockupBuildRun;
}>();

const TICK_MS = 1000;
const PREFIX = "dms.mockup.build_page";
const STATE_LOOK: Readonly<
  Record<MockupBuildState, { icon: string; text: string }>
> = {
  waiting: { icon: "i-ph-clock", text: "text-muted" },
  building: { icon: "i-ph-hammer-fill", text: "text-info" },
  checking: { icon: "i-ph-magnifying-glass-bold", text: "text-warning" },
  built: { icon: "i-ph-check-circle-fill", text: "text-success" },
  failed: { icon: "i-ph-x-circle-fill", text: "text-error" },
};

const { t, locale } = useI18n();
const { building, title, runs, handoff } = props.workbench;
const { plan, buildable, isRunning, isSending, prompt } = building;
const { copyText, isCopied, iconOf } = useCopyFeedback();
const assistant = useAssistantActions();
const now = useNow({ interval: TICK_MS });

const count = (state: MockupBuildState): number =>
  props.run.pages.filter((page) => page.state === state).length;
const built = computed(() => count("built"));
const failed = computed(() => count("failed"));
const progress = computed(() => {
  const total = props.run.pages.length;
  const pages = t(
    `${PREFIX}.progress`,
    { built: built.value, total },
    built.value,
  );
  return failed.value > 0
    ? `${pages}, ${t(`${PREFIX}.failures`, { count: failed.value })}.`
    : `${pages}.`;
});
const isSilent = computed(() => isBuildSilent(props.run, now.value.getTime()));
const newsAge = computed(() =>
  buildNewsAge(props.run, locale.value, now.value.getTime()),
);
const isTalking = computed(() => runs.isRunning("build"));
/** Whether the assistant takes the build: it works on it, or it is in this tab and left no request unclaimed. */
const hasAssistant = computed(
  () => isTalking.value || (!!assistant.value && !handoff.isUnclaimed.value),
);
const givesPrompt = computed(
  () =>
    isRunning.value &&
    !hasAssistant.value &&
    (isBuildUntaken(props.run) || isSilent.value),
);
const rows = computed(() =>
  props.run.pages.map((page) => ({
    page,
    look: STATE_LOOK[page.state],
    pending:
      page.state === "waiting"
        ? buildable.value.find(({ id }) => id === page.id)
        : undefined,
  })),
);
const leftOut = computed(() => {
  const inRun = new Set(props.run.pages.map(({ id }) => id));
  return [...buildable.value, ...plan.value.toSync].filter(
    ({ id }) => !inRun.has(id),
  );
});

/** A page can be run again once it failed, or once the agent that worked on it stopped. */
function canRetry(page: MockupBuildPage): boolean {
  if (page.state === "failed") return true;
  return isSilent.value && !isPageOver(page) && page.state !== "waiting";
}
</script>

<template>
  <header class="flex flex-wrap items-start justify-between gap-4">
    <div class="min-w-0 flex-1">
      <h1 class="text-highlighted text-xl font-semibold">
        {{ t(`${PREFIX}.${isRunning ? "running" : "over"}`, { title }) }}
      </h1>
      <p class="text-muted mt-1 flex flex-wrap gap-x-1 text-sm">
        <span role="status" data-dms-mockup-build-progress>{{ progress }}</span>
        <span data-dms-mockup-build-news>
          {{ t(`${PREFIX}.news`, { age: newsAge }) }}
        </span>
      </p>
    </div>
    <div class="flex flex-wrap gap-2">
      <UButton
        color="neutral"
        :variant="isRunning ? 'ghost' : 'solid'"
        data-dms-mockup-build-end
        @click="building.end"
      >
        {{ t(`${PREFIX}.${isRunning ? "end" : "again"}`) }}
      </UButton>
      <UButton
        v-if="isRunning && hasAssistant"
        color="neutral"
        variant="outline"
        icon="i-ph-chat-circle"
        data-dms-mockup-build-hand-over
        @click="building.handOver"
      >
        {{ t(`${PREFIX}.${isTalking ? "conversation" : "hand_over"}`) }}
      </UButton>
    </div>
  </header>
  <UProgress
    :model-value="built + failed"
    :max="run.pages.length"
    size="sm"
    :aria-label="t(`${PREFIX}.progress_label`)"
  />
  <UAlert
    v-if="isSilent"
    color="warning"
    variant="subtle"
    icon="i-ph-warning"
    :title="t(`${PREFIX}.silent`, { age: newsAge })"
    :description="t(`${PREFIX}.silent_hint`)"
    data-dms-mockup-build-silent
  />

  <section
    v-if="givesPrompt && prompt"
    class="border-default bg-default border-thin space-y-2 rounded-lg p-4"
    data-dms-mockup-build-prompt
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-highlighted text-sm font-semibold">
        {{ t(`${PREFIX}.prompt`) }}
      </h2>
      <UButton
        size="sm"
        :icon="iconOf(true)"
        data-dms-mockup-build-copy
        @click="copyText(prompt, true)"
      >
        {{ t(`dms.mockup.${isCopied(true) ? "copied" : "copy_prompt"}`) }}
      </UButton>
    </div>
    <pre
      class="text-default bg-elevated rounded-md p-3 text-sm break-words whitespace-pre-wrap"
      data-dms-mockup-build-prompt-text
      >{{ prompt }}</pre>
  </section>

  <ul
    class="border-default bg-default divide-default divide-y-thin border-thin rounded-lg"
  >
    <li
      v-for="{ page, look, pending } in rows"
      :key="page.id"
      class="flex items-start gap-3 px-4 py-3"
      :data-dms-mockup-build-run-row="page.id"
      :data-dms-mockup-build-run-state="page.state"
    >
      <UIcon
        :name="look.icon"
        class="mt-0.5 size-4 shrink-0"
        :class="look.text"
      />
      <div class="min-w-0 flex-1">
        <p class="text-highlighted text-sm font-medium break-words">
          {{ page.title }}
        </p>
        <p
          v-if="page.error"
          class="text-error mt-1 text-sm break-words whitespace-pre-line"
          data-dms-mockup-build-error
        >
          {{ page.error }}
        </p>
        <MockupBuildChanges v-else-if="pending" :page="pending" />
      </div>
      <span class="mt-0.5 text-xs" :class="look.text">
        {{ t(`${PREFIX}.state_${page.state}`) }}
      </span>
      <UButton
        v-if="canRetry(page)"
        size="xs"
        color="neutral"
        variant="outline"
        icon="i-ph-arrow-clockwise"
        :disabled="isSending"
        :aria-label="t(`${PREFIX}.retry_page`, { title: page.title })"
        :data-dms-mockup-build-retry="page.id"
        @click="building.retry([page.id])"
      >
        {{ t(`${PREFIX}.retry`) }}
      </UButton>
    </li>
  </ul>
  <p
    v-if="leftOut.length > 0"
    class="text-muted text-sm break-words"
    data-dms-mockup-build-left-out
  >
    {{
      t(`${PREFIX}.left_out`, {
        pages: leftOut.map((page) => page.title).join(", "),
      })
    }}
  </p>
</template>
