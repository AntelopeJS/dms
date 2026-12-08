<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import MockupCreateDatabase from "./MockupCreateDatabase.vue";
import MockupCreateFiles from "./MockupCreateFiles.vue";
import type { MockupDatabaseChoice, MockupDraft } from "./submitMockup";

/**
 * Creates a mockup: its title, which its folder name is made from, and, when
 * the DMS assistant is there to take them, what it is (a description), the
 * files and images to draw it from, and the database to draw it over. Without
 * an assistant, the form asks for the title alone. `prefill` is what the form
 * starts with each time it opens. Open while `open` is true.
 */
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{
  saving: boolean;
  /** The DMS assistant takes the request: the form asks for the whole of it. */
  hasAssistant: boolean;
  prefill?: { title?: string; description?: string };
}>();
const emit = defineEmits<{ submit: [draft: MockupDraft] }>();

const MAX_TITLE_LENGTH = 120;
const DESCRIPTION_ROWS = 6;

const { t } = useI18n();
const formId = useId();
const title = ref("");
const description = ref("");
const files = ref<File[]>([]);
const database = ref<MockupDatabaseChoice>();
const isDatabasePending = ref(false);

watch(
  open,
  (isOpen) => {
    if (!isOpen) return;
    title.value = props.prefill?.title ?? "";
    description.value = props.prefill?.description ?? "";
    files.value = [];
    database.value = undefined;
  },
  { immediate: true },
);

const trimmed = computed(() => title.value.trim());
const isWaitingForDatabase = computed(
  () => props.hasAssistant && isDatabasePending.value,
);
const canSubmit = computed(
  () => trimmed.value !== "" && !props.saving && !isWaitingForDatabase.value,
);

function submit(): void {
  if (!canSubmit.value) return;
  emit(
    "submit",
    props.hasAssistant
      ? {
          title: trimmed.value,
          description: description.value,
          files: files.value,
          ...(database.value && { database: database.value }),
        }
      : { title: trimmed.value, description: "", files: [] },
  );
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('dms.mockup.new_title')"
    :description="
      hasAssistant
        ? t('dms.mockup.new_hint_assistant')
        : t('dms.mockup.new_hint_title_only')
    "
  >
    <template #body>
      <form
        :id="formId"
        class="space-y-4"
        data-dms-mockup-new-modal
        @submit.prevent="submit"
      >
        <UFormField :label="t('dms.mockup.new_title_label')" required>
          <UInput
            v-model="title"
            class="w-full"
            autofocus
            :maxlength="MAX_TITLE_LENGTH"
            :placeholder="t('dms.mockup.new_title_placeholder')"
            data-dms-mockup-new-title
          />
        </UFormField>
        <template v-if="hasAssistant">
          <UFormField :label="t('dms.mockup.new_description_label')">
            <UTextarea
              v-model="description"
              class="w-full"
              :rows="DESCRIPTION_ROWS"
              :placeholder="t('dms.mockup.new_description_placeholder')"
              data-dms-mockup-new-description
            />
          </UFormField>
          <MockupCreateFiles v-model:files="files" />
          <MockupCreateDatabase
            v-model:choice="database"
            v-model:pending="isDatabasePending"
            :enabled="open"
          />
          <p
            v-if="isWaitingForDatabase"
            class="text-muted text-xs"
            data-dms-mockup-new-database-pending
          >
            {{ t("dms.mockup.new_database_pending") }}
          </p>
        </template>
      </form>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="open = false">
          {{ t("dms.mockup.cancel") }}
        </UButton>
        <UButton
          type="submit"
          :form="formId"
          :loading="saving"
          :disabled="!canSubmit"
          data-dms-mockup-new-create
        >
          {{ t("dms.mockup.new_create") }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
