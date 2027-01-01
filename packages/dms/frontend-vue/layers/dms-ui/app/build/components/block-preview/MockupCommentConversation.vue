<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { MockupComment } from "../../composables/block-preview/useMockupComments";
import {
  customerWords,
  MOCKUP_OUTCOME_COLORS,
  MOCKUP_REPLY_OUTCOMES,
  type MockupReplyOutcome,
} from "../../utils/mockupAnnotations";

/**
 * The conversation on a customer's comment: what the customer wrote, the
 * replies of the team and the customer's answers, then the reply to send,
 * which the AI may have proposed. The outcome the user picks decides what
 * the reply does with the comment; a reply with none changes nothing. A reply
 * leaves with the next file sent to the customer.
 */
const props = defineProps<{
  comment: MockupComment;
  /** Sends the reply; false when it was not saved, so the text stays. */
  send: (reply: {
    text: string;
    outcome?: MockupReplyOutcome;
  }) => Promise<boolean>;
}>();
const emit = defineEmits<{ back: [] }>();

const { t, locale } = useI18n();
const { processI18n } = useTranslation();

const note = computed(() => props.comment.note);
/** Which file takes a reply not sent yet, in words. */
const leaves = computed(() => {
  const file = props.comment.replyFile;
  if (!file) return t("dms.mockup.comments.leaves_next");
  if (file.kind === "space") {
    return t("dms.mockup.comments.leaves_next_space", {
      space: processI18n(file.title),
    });
  }
  return file.kind === "every"
    ? t("dms.mockup.comments.leaves_next_every")
    : t("dms.mockup.comments.leaves_none");
});
const text = ref("");
const outcome = ref<MockupReplyOutcome>();
const isSending = ref(false);
/** Whether a new proposal of the AI took the place of the one the box showed, until the user edits or sends. */
const isRenewed = ref(false);

/** The text and the outcome of the proposal last put in the reply box: a new one replaces it only while the box holds it as proposed, or is empty with no outcome. */
let proposedText = "";
let proposedOutcome: MockupReplyOutcome | undefined;

watch(
  () => [note.value.id, note.value.proposal?.at],
  ([id], shown) => {
    const isEmpty = text.value.trim() === "" && outcome.value === undefined;
    const isProposed =
      text.value === proposedText && outcome.value === proposedOutcome;
    const isSameNote = id === shown?.[0];
    if (isSameNote && !isEmpty && !isProposed) return;
    isRenewed.value =
      isSameNote && !isEmpty && note.value.proposal !== undefined;
    proposedText = note.value.proposal?.text ?? "";
    proposedOutcome = note.value.proposal?.outcome;
    text.value = proposedText;
    outcome.value = proposedOutcome;
  },
  { immediate: true },
);

const outcomes = computed(() =>
  MOCKUP_REPLY_OUTCOMES.map((value) => ({
    label: t(`dms.mockup.comments.outcome_${value}`),
    value,
  })),
);

/** What sending does to the comment: a closed one stays closed unless the outcome keeps it open. */
const effect = computed(() => {
  if (note.value.status === "open") return `effect_${outcome.value ?? "none"}`;
  return outcome.value === "planned" || outcome.value === "question"
    ? "effect_reopens"
    : "effect_stays_closed";
});

function pick(value: string | number | undefined): void {
  isRenewed.value = false;
  outcome.value = MOCKUP_REPLY_OUTCOMES.find((entry) => entry === value);
}

/** When a reply left: sent in a customer file, or ready for the staging, which the customer reads once the team deploys it. */
const sentOn = ({ sentAt, sentVia }: { sentAt: string; sentVia?: "staging" }) =>
  t(
    sentVia === "staging"
      ? "dms.mockup.comments.ready_on"
      : "dms.mockup.comments.sent_on",
    {
      date: new Date(sentAt).toLocaleDateString(locale.value, {
        dateStyle: "long",
      }),
    },
  );

async function sendReply(): Promise<void> {
  const reply = text.value.trim();
  if (!reply || isSending.value) return;
  isSending.value = true;
  try {
    const isSaved = await props.send({
      text: reply,
      ...(outcome.value && { outcome: outcome.value }),
    });
    if (!isSaved) return;
    isRenewed.value = false;
    text.value = "";
    outcome.value = undefined;
  } finally {
    isSending.value = false;
  }
}
</script>

<template>
  <div class="border-default border-b-thin flex items-center px-2 pb-2">
    <UButton
      size="xs"
      color="neutral"
      variant="ghost"
      icon="i-ph-arrow-left"
      data-dms-mockup-conversation-back
      @click="emit('back')"
    >
      {{ t("dms.mockup.comments.all") }}
    </UButton>
  </div>
  <div class="space-y-3 px-3 py-3 text-sm" data-dms-mockup-conversation>
    <p>
      <span class="text-highlighted block font-medium">
        {{
          comment.page
            ? processI18n(comment.page.title)
            : t("dms.mockup.comments.no_page")
        }}
      </span>
      <span v-if="note.version" class="text-muted block text-xs">
        {{ t("dms.mockup.comments.pinned_on", { version: note.version }) }}
      </span>
    </p>
    <div class="bg-elevated me-6 rounded-md px-3 py-2">
      <p class="text-muted text-xs">
        {{ t("dms.mockup.comments.from_customer") }}
      </p>
      <p class="text-default break-words whitespace-pre-wrap">
        {{ customerWords(note) }}
      </p>
    </div>
    <div
      v-for="message in note.messages ?? []"
      :key="message.id"
      class="rounded-md px-3 py-2"
      :class="
        message.from === 'customer'
          ? 'bg-elevated me-6'
          : 'border-default border-thin ms-6'
      "
      :data-dms-mockup-conversation-message="message.from"
    >
      <p class="text-muted flex items-center justify-between gap-2 text-xs">
        <span>
          {{
            message.from === "customer"
              ? t("dms.mockup.comments.from_customer")
              : t("dms.mockup.comments.from_team")
          }}
        </span>
        <UBadge
          v-if="message.outcome"
          size="sm"
          variant="soft"
          :color="MOCKUP_OUTCOME_COLORS[message.outcome]"
          :data-dms-mockup-conversation-outcome-badge="message.outcome"
        >
          {{ t(`dms.mockup.comments.outcome_${message.outcome}`) }}
        </UBadge>
      </p>
      <p class="text-default break-words whitespace-pre-wrap">
        {{ message.text }}
      </p>
      <p
        v-if="message.from === 'team'"
        class="text-dimmed mt-1 text-xs"
        data-dms-mockup-conversation-sent
      >
        {{
          message.sentAt
            ? sentOn({ sentAt: message.sentAt, sentVia: message.sentVia })
            : leaves
        }}
      </p>
    </div>
    <div class="border-default border-t-thin space-y-2 pt-3">
      <p class="text-highlighted font-medium">
        {{
          note.proposal
            ? t("dms.mockup.comments.proposed")
            : t("dms.mockup.comments.your_reply")
        }}
      </p>
      <p
        v-if="isRenewed"
        class="text-muted text-xs"
        data-dms-mockup-conversation-renewed
      >
        {{ t("dms.mockup.comments.proposal_renewed") }}
      </p>
      <UTextarea
        v-model="text"
        :rows="4"
        autoresize
        class="w-full"
        :aria-label="
          note.proposal
            ? t('dms.mockup.comments.proposed')
            : t('dms.mockup.comments.your_reply')
        "
        data-dms-mockup-conversation-reply
        @update:model-value="isRenewed = false"
      />
      <DmsSegmentedControl
        :model-value="outcome"
        :items="outcomes"
        :aria-label="t('dms.mockup.comments.outcome')"
        data-dms-mockup-conversation-outcome
        @update:model-value="pick"
        @reselect="pick(undefined)"
      />
      <p class="text-muted text-xs" data-dms-mockup-conversation-effect>
        {{ t(`dms.mockup.comments.${effect}`) }}
      </p>
      <div class="flex justify-end">
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          :loading="isSending"
          :disabled="!text.trim()"
          data-dms-mockup-conversation-send
          @click="sendReply"
        >
          {{ t("dms.mockup.comments.send") }}
        </UButton>
      </div>
    </div>
  </div>
</template>
