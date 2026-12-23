<script setup lang="ts">
import { useNow } from "@vueuse/core";
import { computed } from "vue";
import { useCopyFeedback } from "../../../composables/clipboard/useCopyFeedback";
import { useStudioReturn } from "../../../composables/layout/studioReturn";
import { useAssistantActions } from "../../../composables/block-preview/useAssistantActions";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import {
  buildNewsAge,
  isBuildSilent,
  isBuildUntaken,
  type MockupBuildRun,
  type MockupBuildState,
} from "../../../utils/mockupBuildRun";

/**
 * A build started in the Studio, as the agent reports it: how many pages are
 * done, when the last news came, so an agent that stopped shows, and whether
 * the page shown follows it. Without an assistant it gives the prompt that has
 * the user's own agent take the build, until that agent reports, and again
 * once it goes silent.
 */
const props = defineProps<{
  workbench: MockupWorkbench;
  run: MockupBuildRun;
}>();

const TICK_MS = 1000;
const PREFIX = "dms.mockup.build_page";

const { t, locale } = useI18n();
const { building, title, runs, handoff } = props.workbench;
const { list, isRunning, prompt } = building;
const { copyText, isCopied, iconOf } = useCopyFeedback();
const assistant = useAssistantActions();
const appPath = useStudioReturn();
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
  return `${pages}.`;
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
</script>

<template>
  <header class="border-default bg-default border-b-thin space-y-3 px-4 py-3">
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div class="min-w-0 flex-1 basis-72">
        <h1 class="text-highlighted text-lg font-semibold break-words">
          {{ t(`${PREFIX}.${isRunning ? "running" : "over"}`, { title }) }}
        </h1>
        <div class="text-muted flex flex-wrap items-center gap-x-3 text-sm">
          <span role="status" data-dms-mockup-build-progress>
            {{ progress }}
          </span>
          <UButton
            v-if="failed > 0"
            size="sm"
            color="error"
            variant="link"
            class="px-0"
            data-dms-mockup-build-failures
            @click="list.filterBy('failed')"
          >
            {{ t(`${PREFIX}.failures`, { count: failed }) }}
          </UButton>
          <span data-dms-mockup-build-news>
            {{ t(`${PREFIX}.news`, { age: newsAge }) }}
          </span>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <span
          v-if="isRunning && list.isFollowing.value"
          class="text-info flex items-center gap-1.5 text-sm"
          data-dms-mockup-build-following
        >
          <UIcon name="i-ph-eye" class="size-4" />
          {{ t(`${PREFIX}.following`) }}
        </span>
        <UButton
          v-else-if="isRunning"
          color="neutral"
          variant="outline"
          icon="i-ph-eye"
          data-dms-mockup-build-follow
          @click="list.follow"
        >
          {{ t(`${PREFIX}.follow`) }}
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
        <UButton
          color="neutral"
          :variant="isRunning ? 'ghost' : 'outline'"
          data-dms-mockup-build-end
          @click="building.end"
        >
          {{ t(`${PREFIX}.${isRunning ? "end" : "again"}`) }}
        </UButton>
        <UButton
          v-if="!isRunning && built > 0"
          icon="i-ph-arrow-square-out"
          :to="appPath"
          data-dms-mockup-build-app
        >
          {{ t(`${PREFIX}.open_app`) }}
        </UButton>
      </div>
    </div>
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
      class="space-y-2"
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
        class="text-default bg-elevated max-h-40 overflow-y-auto rounded-md p-3 text-sm break-words whitespace-pre-wrap"
        data-dms-mockup-build-prompt-text
        >{{ prompt }}</pre>
    </section>
  </header>
</template>
