<script setup lang="ts">
import { computed } from "vue";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import {
  MOCKUP_QUESTION_TABS,
  type MockupQuestionTab,
} from "../../../utils/mockupQuestions";
import MockupQuestionModal from "./MockupQuestionModal.vue";
import MockupQuestionRow from "./MockupQuestionRow.vue";

/**
 * The Questions tab: the points to settle with the customer, by addressee.
 * The tabs split the questions to answer (the AI's drafts first), those an
 * answer came for and those answered; the search and the addressee narrow
 * them. Add a question opens the form, which edits one too.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();

const { t } = useI18n();
const { questions } = props.workbench;
const {
  tab,
  search,
  addressee,
  hasFailed,
  counts,
  addressees,
  groups,
  unreadable,
} = questions;

/** The value of the addressee filter that shows everyone's questions. */
const EVERYONE = "~everyone";

const tabItems = computed(() =>
  MOCKUP_QUESTION_TABS.map((value: MockupQuestionTab) => ({
    label: t(`dms.mockup.questions.tab_${value}`, {
      count: counts.value[value],
    }),
    value,
  })),
);

const addresseeItems = computed(() => [
  { label: t("dms.mockup.questions.everyone"), value: EVERYONE },
  ...addressees.value.map((name) => ({ label: name, value: name })),
]);

const addresseeChoice = computed({
  get: () => addressee.value ?? EVERYONE,
  set: (value: string) => {
    addressee.value = value === EVERYONE ? undefined : value;
  },
});

const isEmpty = computed(() => questions.questions.value.length === 0);

const emptyText = computed(() =>
  search.value.trim() || addressee.value !== undefined
    ? t("dms.mockup.questions.empty_search")
    : t(`dms.mockup.questions.empty_${tab.value}`),
);
</script>

<template>
  <section
    class="bg-default min-h-0 flex-1 overflow-y-auto"
    data-dms-mockup-questions
  >
    <div class="mx-auto flex max-w-4xl flex-col gap-5 px-6 py-8">
      <header class="flex items-start justify-between gap-4">
        <div>
          <h1 class="text-highlighted text-xl font-semibold">
            {{ t("dms.mockup.questions.title") }}
          </h1>
          <p class="text-muted mt-1 text-sm">
            {{ t("dms.mockup.questions.description") }}
          </p>
        </div>
        <UButton
          color="neutral"
          variant="outline"
          icon="i-ph-plus"
          data-dms-mockup-questions-add
          @click="questions.edit('new')"
        >
          {{ t("dms.mockup.questions.add") }}
        </UButton>
      </header>
      <UAlert
        v-if="unreadable.length > 0"
        color="warning"
        variant="subtle"
        icon="i-ph-warning"
        :title="
          t(
            'dms.mockup.questions.unreadable_title',
            { count: unreadable.length },
            unreadable.length,
          )
        "
        :description="t('dms.mockup.questions.unreadable_text')"
        data-dms-mockup-questions-unreadable
      />
      <UAlert
        v-if="hasFailed"
        color="error"
        variant="subtle"
        icon="i-ph-warning-circle"
        :title="t('dms.mockup.questions.failed')"
        data-dms-mockup-questions-failed
      />
      <div
        v-if="isEmpty"
        class="flex flex-col items-center gap-2 py-16 text-center"
        data-dms-mockup-questions-empty
      >
        <UIcon name="i-ph-chat-circle-text" class="text-muted size-8" />
        <h2 class="text-highlighted font-semibold">
          {{ t("dms.mockup.questions.empty_title") }}
        </h2>
        <p class="text-muted max-w-sm text-sm">
          {{ t("dms.mockup.questions.empty_text") }}
        </p>
      </div>
      <template v-else>
        <div class="flex flex-wrap items-center gap-3">
          <DmsSegmentedControl
            v-model="tab"
            :items="tabItems"
            :aria-label="t('dms.mockup.questions.tabs')"
            data-dms-mockup-questions-tabs
          />
          <div class="ms-auto flex items-center gap-2">
            <USelect
              v-if="addressees.length > 1"
              v-model="addresseeChoice"
              :items="addresseeItems"
              size="sm"
              class="w-48"
              :aria-label="t('dms.mockup.questions.addressee_filter')"
              :content="{ 'data-dms-chrome': '' }"
              data-dms-mockup-questions-addressee
            />
            <UInput
              v-model="search"
              size="sm"
              icon="i-ph-magnifying-glass"
              class="w-56"
              :placeholder="t('dms.mockup.questions.search')"
              :aria-label="t('dms.mockup.questions.search')"
              data-dms-mockup-questions-search
            />
          </div>
        </div>
        <section
          v-for="group in groups"
          :key="group.addressee ?? ''"
          data-dms-mockup-questions-group
        >
          <h2 class="text-highlighted mb-2 text-sm font-semibold">
            {{
              group.addressee === undefined
                ? t("dms.mockup.questions.no_addressee")
                : t("dms.mockup.questions.for", { name: group.addressee })
            }}
          </h2>
          <ul
            class="border-default border-thin divide-default divide-y-thin rounded-lg"
          >
            <MockupQuestionRow
              v-for="question in group.questions"
              :key="question.id"
              :question="question"
              :questions="questions"
            />
          </ul>
        </section>
        <p
          v-if="groups.length === 0"
          class="text-muted py-10 text-center text-sm"
          data-dms-mockup-questions-none
        >
          {{ emptyText }}
        </p>
      </template>
    </div>
    <MockupQuestionModal :questions="questions" />
  </section>
</template>
