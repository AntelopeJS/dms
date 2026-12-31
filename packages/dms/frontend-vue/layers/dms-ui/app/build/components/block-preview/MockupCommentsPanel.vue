<script setup lang="ts">
import { computed } from "vue";
import type {
  MockupComment,
  MockupComments,
  MockupCommentsFilter,
} from "../../composables/block-preview/useMockupComments";
import { isCustomerNote } from "../../utils/mockupAnnotations";
import MockupCommentConversation from "./MockupCommentConversation.vue";
import MockupFloatingPanel from "./MockupFloatingPanel.vue";

/**
 * The Comments panel over the Diagram and Flows tabs: the team's open
 * comments, the customer's open comments or every resolved one, each with its
 * page, the state it was pinned in and the flows that show it. A click on one
 * goes to it in the tab on screen, and on a customer's comment opens its
 * conversation in place of the list.
 */
const props = defineProps<{ comments: MockupComments }>();

const { t } = useI18n();
const { processI18n } = useTranslation();

const FILTERS: readonly MockupCommentsFilter[] = [
  "team",
  "customer",
  "resolved",
];
const filters = computed(() =>
  FILTERS.map((value) => {
    const count = props.comments.counts.value[value];
    return {
      label: t(`dms.mockup.comments.filter_${value}`),
      value,
      ...(value !== "resolved" && count > 0 && { count }),
    };
  }),
);
const filter = computed(() => props.comments.filter.value);
const conversation = computed(() => props.comments.conversation.value);

function choose(value: string | number | undefined): void {
  const next = FILTERS.find((entry) => entry === value);
  if (next) props.comments.choose(next);
}

function sendReply(
  reply: Parameters<MockupComments["reply"]>[1],
): Promise<boolean> {
  const shown = conversation.value;
  return shown
    ? props.comments.reply(shown.note.id, reply)
    : Promise.resolve(false);
}

/** What waits on a customer's comment: a reply the AI proposed, or an answer of the customer. */
function waiting({ note }: MockupComment): string | undefined {
  if (!isCustomerNote(note)) return undefined;
  if (note.proposal) return t("dms.mockup.comments.to_check");
  return note.messages?.at(-1)?.from === "customer"
    ? t("dms.mockup.comments.answered")
    : undefined;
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
    <MockupCommentConversation
      v-if="conversation"
      :comment="conversation"
      :send="sendReply"
      @back="comments.leave"
    />
    <template v-else>
      <div class="px-3 py-2">
        <DmsSegmentedControl
          :model-value="filter"
          :items="filters"
          :aria-label="t('dms.mockup.comments.shown')"
          @update:model-value="choose"
        />
      </div>
      <p
        v-if="comments.shown.value.length === 0"
        class="text-muted px-3 pb-3 text-sm"
        data-dms-mockup-comments-empty
      >
        {{ t(`dms.mockup.comments.none_${filter}`) }}
      </p>
      <DmsRowButton
        v-for="comment in comments.shown.value"
        :key="comment.note.id"
        class="border-default border-t-thin flex-col items-start gap-1 px-3 py-2.5 text-start text-sm"
        :data-dms-mockup-comment-row="comment.note.id"
        @click="comments.pick(comment)"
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
          <UBadge
            v-if="waiting(comment)"
            size="sm"
            variant="soft"
            color="warning"
            class="ms-auto shrink-0"
            data-dms-mockup-comment-waiting
          >
            {{ waiting(comment) }}
          </UBadge>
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
    </template>
  </MockupFloatingPanel>
</template>
