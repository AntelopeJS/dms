<script setup lang="ts">
import { computed } from "vue";
import type { MockupCustomerImport } from "../../composables/block-preview/useMockupCustomerImport";
import type { MockupPageState } from "../../utils/mockup";
import { statePageId } from "../../utils/mockupPageStates";

/**
 * Imports a customer's comments and answers, from the mail pasted or the
 * file dropped, and says what became of them, as it says what became of a
 * fetch from the staging. The comments on a page the
 * mockup no longer has, and the answers to a question it no longer has, are
 * listed whole: nothing else keeps them.
 */
const props = defineProps<{
  importing: MockupCustomerImport;
  pages: readonly MockupPageState[];
}>();

const { t } = useI18n();
const {
  isOpen,
  text,
  comments,
  answers,
  questions,
  problem,
  isImporting,
  report,
  run,
  drop,
  staging,
} = props.importing;

/** Leaves the report for the Connect a staging window, to change the address or the secret. */
function changeStaging(): void {
  isOpen.value = false;
  void staging.open();
}

/** The title of each page and of each state, by the id a comment names: a state reads as its page and its own title. */
const titles = computed(
  () =>
    new Map(
      props.pages.flatMap(({ id, title, states = [] }) => [
        [id, title] as const,
        ...states.map(
          (state) =>
            [statePageId(id, state.name), `${title}, ${state.title}`] as const,
        ),
      ]),
    ),
);
const pageNames = computed(() =>
  [
    ...new Set(
      comments.value.map(({ page }) => titles.value.get(page) ?? page),
    ),
  ].join(", "),
);

/** Each count of the report, with the words that say it. */
const COUNTS = [
  ["added", "added"],
  ["updated", "updated"],
  ["answered", "answered"],
  ["unchanged", "unchanged"],
  ["withdrawn", "withdrawn"],
  ["questionsAnswered", "questions_answered"],
  ["questionsUnchanged", "questions_unchanged"],
] as const;

/** The words of the dialog: a fetch from the staging says where its comments come from, and that none came. */
const isStaging = computed(() => report.value?.source === "staging");

const outcome = computed(() => {
  const done = report.value;
  if (!done) return [];
  const lines = COUNTS.flatMap(([kind, words]) =>
    done[kind]
      ? [
          t(
            `dms.mockup.customer_import.${words}`,
            { count: done[kind] },
            done[kind],
          ),
        ]
      : [],
  );
  return lines.length || !isStaging.value
    ? lines
    : [t("dms.mockup.customer_import.staging_nothing")];
});
</script>

<template>
  <UModal
    v-model:open="isOpen"
    :content="{ 'data-dms-chrome': '' }"
    :title="
      t(
        isStaging
          ? 'dms.mockup.customer_import.staging_title'
          : 'dms.mockup.customer_import.title',
      )
    "
    :description="
      t(
        isStaging
          ? 'dms.mockup.customer_import.staging_description'
          : 'dms.mockup.customer_import.description',
      )
    "
  >
    <template #body>
      <div
        v-if="report"
        class="flex flex-col gap-3 text-sm"
        role="status"
        data-dms-mockup-customer-import-report
      >
        <p v-for="line in outcome" :key="line" class="text-default">
          {{ line }}
        </p>
        <UAlert
          v-if="report.missing.length"
          color="warning"
          variant="subtle"
          icon="i-ph-warning"
          :title="t('dms.mockup.customer_import.missing')"
        >
          <template #description>
            <ul class="flex flex-col gap-1">
              <li v-for="comment in report.missing" :key="comment.id">
                <strong>{{ comment.page }}</strong>
                <p class="break-words whitespace-pre-wrap">
                  {{ comment.text }}
                </p>
              </li>
            </ul>
          </template>
        </UAlert>
        <UAlert
          v-if="report.missingAnswers.length"
          color="warning"
          variant="subtle"
          icon="i-ph-warning"
          :title="t('dms.mockup.customer_import.missing_answers')"
        >
          <template #description>
            <ul class="flex flex-col gap-1">
              <li
                v-for="answer in report.missingAnswers"
                :key="answer.id"
                class="break-words whitespace-pre-wrap"
              >
                {{ answer.text }}
              </li>
            </ul>
          </template>
        </UAlert>
        <UAlert
          v-if="report.missingQuestions.length"
          color="warning"
          variant="subtle"
          icon="i-ph-warning"
          :title="t('dms.mockup.customer_import.missing_questions')"
        >
          <template #description>
            <ul class="flex flex-col gap-1">
              <li
                v-for="answer in report.missingQuestions"
                :key="answer.question"
                class="break-words whitespace-pre-wrap"
              >
                {{ answer.text }}
              </li>
            </ul>
          </template>
        </UAlert>
      </div>
      <div v-else class="flex flex-col gap-3">
        <UFormField
          :label="t('dms.mockup.customer_import.paste')"
          :error="problem"
        >
          <UTextarea
            v-model="text"
            class="w-full"
            :rows="6"
            autofocus
            data-dms-mockup-customer-import-text
          />
        </UFormField>
        <DmsDropZone
          class="gap-2 p-4 text-center text-sm"
          data-dms-mockup-customer-import-drop
          @select="drop"
        >
          <UIcon name="i-ph-file-arrow-down" class="text-muted size-4" />
          {{ t("dms.mockup.customer_import.drop") }}
        </DmsDropZone>
        <p v-if="comments.length" class="text-default text-sm" role="status">
          {{
            t(
              "dms.mockup.customer_import.found",
              { count: comments.length, pages: pageNames },
              comments.length,
            )
          }}
        </p>
        <p v-if="answers.length" class="text-default text-sm" role="status">
          {{
            t(
              "dms.mockup.customer_import.found_answers",
              { count: answers.length },
              answers.length,
            )
          }}
        </p>
        <p v-if="questions.length" class="text-default text-sm" role="status">
          {{
            t(
              "dms.mockup.customer_import.found_questions",
              { count: questions.length },
              questions.length,
            )
          }}
        </p>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          v-if="isStaging"
          color="neutral"
          variant="ghost"
          class="me-auto"
          data-dms-mockup-staging-change
          @click="changeStaging"
        >
          {{ t("dms.mockup.staging_connect.change") }}
        </UButton>
        <UButton color="neutral" variant="ghost" @click="isOpen = false">
          {{ t("dms.mockup.close") }}
        </UButton>
        <UButton
          v-if="!report"
          :disabled="!comments.length && !answers.length && !questions.length"
          :loading="isImporting"
          data-dms-mockup-customer-import-run
          @click="run"
        >
          {{ t("dms.mockup.customer_import.run") }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
