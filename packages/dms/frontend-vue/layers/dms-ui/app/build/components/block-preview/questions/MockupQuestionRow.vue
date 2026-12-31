<script setup lang="ts">
import { computed, ref } from "vue";
import type { DropdownMenuItem } from "@nuxt/ui";
import type { MockupQuestions } from "../../../composables/block-preview/useMockupQuestions";
import {
  MOCKUP_QUESTION_COLORS,
  type MockupQuestion,
} from "../../../utils/mockupQuestions";

/**
 * One question of the Questions tab: its number, text and detail, its
 * status as a badge, the page or flow it is about, the answers it got, and
 * the one action its status calls for: agree to a draft, answer an open
 * question for the customer, mark one to process answered. The menu edits
 * it, asks it again once answered, and removes it.
 */
const props = defineProps<{
  question: MockupQuestion;
  questions: MockupQuestions;
}>();

const { t } = useI18n();
const isAnswering = ref(false);
const answer = ref("");
const isSaving = ref(false);

const target = computed(() =>
  props.question.link ? props.questions.target(props.question.link) : undefined,
);

/** The one action each status calls for, none for a question answered. */
const ACTIONS: Record<
  MockupQuestion["status"],
  "agree" | "answer" | "mark_answered" | undefined
> = {
  draft: "agree",
  open: "answer",
  to_process: "mark_answered",
  answered: undefined,
};

const action = computed(() => ACTIONS[props.question.status]);

async function save(
  patch: Parameters<MockupQuestions["update"]>[1],
): Promise<boolean> {
  isSaving.value = true;
  try {
    return (
      (await props.questions.update(props.question.id, patch)) !== undefined
    );
  } finally {
    isSaving.value = false;
  }
}

function act(): void {
  if (action.value === "answer") {
    isAnswering.value = !isAnswering.value;
    return;
  }
  void save({ status: action.value === "agree" ? "open" : "answered" });
}

async function saveAnswer(): Promise<void> {
  const text = answer.value.trim();
  if (!text) return;
  if (!(await save({ answer: text }))) return;
  answer.value = "";
  isAnswering.value = false;
}

const menu = computed<DropdownMenuItem[][]>(() => [
  [
    {
      label: t("dms.mockup.questions.edit"),
      icon: "i-ph-pencil-simple",
      onSelect: () => props.questions.edit(props.question),
    },
    ...(props.question.status === "to_process" ||
    props.question.status === "answered"
      ? [
          {
            label: t("dms.mockup.questions.ask_again"),
            icon: "i-ph-arrow-counter-clockwise",
            onSelect: () => void save({ status: "open" }),
          },
        ]
      : []),
  ],
  [
    {
      label: t("dms.mockup.questions.delete"),
      icon: "i-ph-trash",
      color: "error",
      onSelect: () => void props.questions.remove(props.question.id),
    },
  ],
]);
</script>

<template>
  <li
    class="flex items-start gap-4 px-4 py-3"
    :data-dms-mockup-question="question.number"
    :data-status="question.status"
  >
    <span class="text-muted w-10 shrink-0 pt-px text-sm tabular-nums">
      {{ question.number }}
    </span>
    <div class="min-w-0 flex-1">
      <p class="text-highlighted text-sm font-medium break-words">
        {{ question.text }}
      </p>
      <p
        v-if="question.detail"
        class="text-muted mt-0.5 text-sm break-words whitespace-pre-wrap"
      >
        {{ question.detail }}
      </p>
      <div class="mt-1.5 flex flex-wrap items-center gap-2">
        <UBadge
          size="sm"
          variant="soft"
          :color="MOCKUP_QUESTION_COLORS[question.status]"
          data-dms-mockup-question-status
        >
          {{ t(`dms.mockup.questions.status_${question.status}`) }}
        </UBadge>
        <template v-if="question.link && target">
          <UBadge
            v-if="target.isMissing"
            size="sm"
            variant="soft"
            color="error"
            icon="i-ph-link-break"
            data-dms-mockup-question-link-gone
          >
            {{
              target.kind === "page"
                ? t("dms.mockup.questions.page_gone", { page: target.title })
                : t("dms.mockup.questions.flow_gone", { flow: target.title })
            }}
          </UBadge>
          <UButton
            v-else
            size="xs"
            color="neutral"
            variant="link"
            :icon="target.kind === 'flow' ? 'i-ph-path' : 'i-ph-browser'"
            class="px-0"
            data-dms-mockup-question-link
            @click="questions.open(question.link)"
          >
            {{ target.title }}
          </UButton>
        </template>
        <span v-if="question.topic" class="text-dimmed text-xs">
          {{ question.topic }}
        </span>
      </div>
      <div
        v-for="(given, index) in question.answers ?? []"
        :key="index"
        class="bg-elevated mt-2 rounded-md px-3 py-2 text-sm"
        data-dms-mockup-question-answer
      >
        <p class="text-muted text-xs">
          {{
            given.by === "customer"
              ? t("dms.mockup.questions.from_customer")
              : t("dms.mockup.questions.written_by_team")
          }}
        </p>
        <p class="text-default break-words whitespace-pre-wrap">
          {{ given.text }}
        </p>
        <p
          v-if="given.question !== question.text"
          class="text-dimmed mt-1 text-xs break-words"
        >
          {{
            t("dms.mockup.questions.earlier_wording", {
              question: given.question,
            })
          }}
        </p>
      </div>
      <form
        v-if="isAnswering"
        class="mt-2 flex flex-col gap-2"
        data-dms-mockup-question-answering
        @submit.prevent="saveAnswer"
      >
        <UTextarea
          v-model="answer"
          :rows="3"
          autoresize
          autofocus
          class="w-full"
          :aria-label="t('dms.mockup.questions.answer_label')"
          :placeholder="t('dms.mockup.questions.answer_label')"
        />
        <div class="flex justify-end gap-2">
          <UButton
            size="sm"
            color="neutral"
            variant="ghost"
            @click="isAnswering = false"
          >
            {{ t("dms.mockup.questions.cancel") }}
          </UButton>
          <UButton
            type="submit"
            size="sm"
            color="neutral"
            variant="outline"
            :disabled="!answer.trim()"
            :loading="isSaving"
            data-dms-mockup-question-answer-save
          >
            {{ t("dms.mockup.questions.save_answer") }}
          </UButton>
        </div>
      </form>
    </div>
    <div class="flex shrink-0 items-center gap-1">
      <UButton
        v-if="action && !isAnswering"
        size="xs"
        color="neutral"
        variant="outline"
        :loading="isSaving"
        :data-dms-mockup-question-action="action"
        @click="act"
      >
        {{ t(`dms.mockup.questions.${action}`) }}
      </UButton>
      <UDropdownMenu
        :items="menu"
        :content="{ align: 'end', 'data-dms-chrome': '' }"
      >
        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-ph-dots-three"
          :aria-label="
            t('dms.mockup.questions.more', { number: question.number })
          "
          data-dms-mockup-question-menu
        />
      </UDropdownMenu>
    </div>
  </li>
</template>
