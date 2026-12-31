<script setup lang="ts">
import { computed } from "vue";
import type { MockupComments } from "../../composables/block-preview/useMockupComments";
import MockupFloatingPanel from "./MockupFloatingPanel.vue";

/**
 * The Comments panel over the Diagram and Flows tabs: the open comments or
 * the resolved ones, each with its page, the state it was pinned in and the
 * flows that show it. A click on one goes to it in the tab on screen.
 */
const props = defineProps<{ comments: MockupComments }>();

const { t } = useI18n();
const { processI18n } = useTranslation();

const statuses = computed(() => [
  { label: t("dms.mockup.pin_open"), value: "open" },
  { label: t("dms.mockup.pin_resolved"), value: "resolved" },
]);
const status = computed(() => props.comments.status.value);

function choose(value: string | number | undefined): void {
  props.comments.choose(value === "resolved" ? "resolved" : "open");
}
</script>

<template>
  <MockupFloatingPanel
    side="right"
    :title="t('dms.mockup.comments.title')"
    :close-label="t('dms.mockup.comments.close')"
    data-dms-mockup-comments
    data-dms-canvas-cover="corner"
    @close="comments.close"
  >
    <div class="px-3 py-2">
      <DmsSegmentedControl
        :model-value="status"
        :items="statuses"
        :aria-label="t('dms.mockup.comments.shown')"
        @update:model-value="choose"
      />
    </div>
    <p
      v-if="comments.shown.value.length === 0"
      class="text-muted px-3 pb-3 text-sm"
      data-dms-mockup-comments-empty
    >
      {{
        status === "open"
          ? t("dms.mockup.comments.none_open")
          : t("dms.mockup.comments.none_resolved")
      }}
    </p>
    <DmsRowButton
      v-for="comment in comments.shown.value"
      :key="comment.note.id"
      class="border-default border-t-thin flex-col items-start gap-1 px-3 py-2.5 text-start text-sm"
      :data-dms-mockup-comment-row="comment.note.id"
      @click="comments.go(comment)"
    >
      <span class="flex w-full min-w-0 items-center gap-2">
        <span
          class="text-3xs rounded-pill flex size-5 shrink-0 items-center justify-center rounded-bl-none font-semibold"
          :class="
            comment.note.status === 'open'
              ? 'bg-primary text-inverted'
              : 'bg-elevated text-muted'
          "
        >
          <UIcon
            v-if="comment.note.status === 'resolved'"
            name="i-ph-check-bold"
            class="size-3"
          />
          <template v-else>{{ comment.number }}</template>
        </span>
        <span class="text-highlighted truncate font-medium">
          {{
            comment.page
              ? processI18n(comment.page.title)
              : t("dms.mockup.comments.no_page")
          }}
        </span>
      </span>
      <span class="text-default">{{ comment.note.text }}</span>
      <span
        v-if="comment.state"
        class="text-dimmed text-xs"
        data-dms-mockup-comment-state
      >
        {{
          t("dms.mockup.flows.state", {
            state: processI18n(comment.state.title),
          })
        }}
      </span>
      <span
        class="text-muted flex items-start gap-1.5 text-xs"
        data-dms-mockup-comment-flows
      >
        <UIcon name="i-ph-path" class="mt-0.5 size-3.5 shrink-0" />
        {{
          comment.flows.length > 0
            ? comment.flows.map((flow) => processI18n(flow.title)).join(", ")
            : t("dms.mockup.comments.no_flow")
        }}
      </span>
    </DmsRowButton>
  </MockupFloatingPanel>
</template>
