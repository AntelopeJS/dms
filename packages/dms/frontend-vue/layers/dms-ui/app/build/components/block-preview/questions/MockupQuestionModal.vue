<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { MockupQuestions } from "../../../composables/block-preview/useMockupQuestions";
import type {
  MockupQuestion,
  MockupQuestionLink,
  MockupQuestionPatch,
} from "../../../utils/mockupQuestions";

/**
 * The form of a question: what to ask, a detail that helps answer it, who
 * must answer, its topic and the page or flow it is about. It adds a
 * question when `editing` is `"new"`, and changes the one it holds
 * otherwise. Saving a draft keeps it a draft: the row agrees to it.
 */
const props = defineProps<{ questions: MockupQuestions }>();

const { t } = useI18n();
const { editing, targets, addressees, target, hasFailed } = props.questions;

/** The value of the link select that names no page and no flow. */
const NO_LINK = "~none";

const text = ref("");
const detail = ref("");
const addressee = ref("");
const topic = ref("");
const link = ref(NO_LINK);
const isSaving = ref(false);

function linkValue(value: MockupQuestionLink | undefined): string {
  if (!value) return NO_LINK;
  return "page" in value ? `page:${value.page}` : `flow:${value.flow}`;
}

function linkOf(value: string): MockupQuestionLink | null {
  const [kind, ...rest] = value.split(":");
  const id = rest.join(":");
  if (kind === "page") return { page: id };
  if (kind === "flow") return { flow: id };
  return null;
}

/** The question the form edits, none while it adds one. */
const edited = computed<MockupQuestion | undefined>(() =>
  editing.value === "new" ? undefined : editing.value,
);

watch(editing, (shown) => {
  if (shown === undefined) return;
  hasFailed.value = false;
  const question = shown === "new" ? undefined : shown;
  text.value = question?.text ?? "";
  detail.value = question?.detail ?? "";
  addressee.value = question?.addressee ?? "";
  topic.value = question?.topic ?? "";
  link.value = linkValue(question?.link);
});

const isOpen = computed({
  get: () => editing.value !== undefined,
  set: (open: boolean) => {
    if (!open) editing.value = undefined;
  },
});

const linkItems = computed(() => {
  const current = edited.value?.link;
  const gone =
    current && target(current).isMissing
      ? [
          {
            label:
              "page" in current
                ? t("dms.mockup.questions.page_gone", { page: current.page })
                : t("dms.mockup.questions.flow_gone", { flow: current.flow }),
            value: linkValue(current),
          },
        ]
      : [];
  return [
    [{ label: t("dms.mockup.questions.no_link"), value: NO_LINK }, ...gone],
    [
      { type: "label" as const, label: t("dms.mockup.questions.pages") },
      ...targets.value.pages.map(({ id, title }) => ({
        label: title,
        value: `page:${id}`,
        icon: "i-ph-browser",
      })),
    ],
    [
      { type: "label" as const, label: t("dms.mockup.questions.flows") },
      ...targets.value.flows.map(({ id, title }) => ({
        label: title,
        value: `flow:${id}`,
        icon: "i-ph-path",
      })),
    ],
  ];
});

/** The fields `fields` changes from `question` as the form opened on it, so a save never writes back a field another tab or the AI changed since. */
function changesOf(
  question: MockupQuestion,
  fields: {
    text: string;
    detail: string;
    addressee: string;
    topic: string;
    link: MockupQuestionLink | null;
  },
): MockupQuestionPatch {
  return {
    ...(fields.text !== question.text && { text: fields.text }),
    ...(fields.detail !== (question.detail ?? "") && { detail: fields.detail }),
    ...(fields.addressee !== (question.addressee ?? "") && {
      addressee: fields.addressee,
    }),
    ...(fields.topic !== (question.topic ?? "") && { topic: fields.topic }),
    ...(linkValue(fields.link ?? undefined) !== linkValue(question.link) && {
      link: fields.link,
    }),
  };
}

async function save(): Promise<void> {
  const asked = text.value.trim();
  if (!asked) return;
  isSaving.value = true;
  const fields = {
    text: asked,
    detail: detail.value.trim(),
    addressee: addressee.value.trim(),
    topic: topic.value.trim(),
    link: linkOf(link.value),
  };
  try {
    const saved = edited.value
      ? await props.questions.update(
          edited.value.id,
          changesOf(edited.value, fields),
        )
      : await props.questions.add({
          text: fields.text,
          ...(fields.detail && { detail: fields.detail }),
          ...(fields.addressee && { addressee: fields.addressee }),
          ...(fields.topic && { topic: fields.topic }),
          ...(fields.link && { link: fields.link }),
        });
    if (saved) editing.value = undefined;
  } finally {
    isSaving.value = false;
  }
}
</script>

<template>
  <UModal
    v-model:open="isOpen"
    :content="{ 'data-dms-chrome': '' }"
    :title="
      edited
        ? t('dms.mockup.questions.edit_title', { number: edited.number })
        : t('dms.mockup.questions.add_title')
    "
    :description="t('dms.mockup.questions.form_description')"
  >
    <template #body>
      <UAlert
        v-if="hasFailed"
        color="error"
        variant="subtle"
        icon="i-ph-warning-circle"
        class="mb-4"
        :title="t('dms.mockup.questions.failed')"
        data-dms-mockup-question-failed
      />
      <form
        id="dms-mockup-question-form"
        class="flex flex-col gap-4"
        data-dms-mockup-question-form
        @submit.prevent="save"
      >
        <UFormField :label="t('dms.mockup.questions.field_text')" required>
          <UTextarea
            v-model="text"
            :rows="2"
            autoresize
            autofocus
            class="w-full"
            data-dms-mockup-question-field="text"
          />
        </UFormField>
        <UFormField
          :label="t('dms.mockup.questions.field_detail')"
          :help="t('dms.mockup.questions.field_detail_help')"
        >
          <UTextarea
            v-model="detail"
            :rows="3"
            autoresize
            class="w-full"
            data-dms-mockup-question-field="detail"
          />
        </UFormField>
        <div class="grid gap-4 sm:grid-cols-2">
          <UFormField :label="t('dms.mockup.questions.field_addressee')">
            <UInputMenu
              v-model="addressee"
              :items="addressees"
              mode="autocomplete"
              class="w-full"
              :content="{ 'data-dms-chrome': '' }"
              data-dms-mockup-question-field="addressee"
            >
              <template #empty="{ searchTerm }">
                {{
                  searchTerm
                    ? t("dms.mockup.questions.new_addressee", {
                        name: searchTerm,
                      })
                    : t("dms.mockup.questions.no_addressee_yet")
                }}
              </template>
            </UInputMenu>
          </UFormField>
          <UFormField :label="t('dms.mockup.questions.field_topic')">
            <UInput
              v-model="topic"
              class="w-full"
              data-dms-mockup-question-field="topic"
            />
          </UFormField>
        </div>
        <UFormField
          :label="t('dms.mockup.questions.field_link')"
          :help="t('dms.mockup.questions.field_link_help')"
        >
          <USelectMenu
            v-model="link"
            :items="linkItems"
            value-key="value"
            class="w-full"
            :content="{ 'data-dms-chrome': '' }"
            data-dms-mockup-question-field="link"
          />
        </UFormField>
      </form>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="isOpen = false">
          {{ t("dms.mockup.questions.cancel") }}
        </UButton>
        <UButton
          type="submit"
          form="dms-mockup-question-form"
          :disabled="!text.trim()"
          :loading="isSaving"
          data-dms-mockup-question-save
        >
          {{
            edited
              ? t("dms.mockup.questions.save")
              : t("dms.mockup.questions.add")
          }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
