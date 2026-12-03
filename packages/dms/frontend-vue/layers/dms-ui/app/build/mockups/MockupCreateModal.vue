<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import type { MockupCreateRequest, MockupTemplate } from "./manage";

/**
 * Creates a mockup by hand: its title, which its folder name is made from,
 * and what it starts from. The assistant button hands the request to the AI
 * assistant instead. Open while `open` is true.
 */
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ saving: boolean }>();
const emit = defineEmits<{
  submit: [request: MockupCreateRequest];
  assistant: [];
}>();

const MAX_TITLE_LENGTH = 120;
const TEMPLATES = [
  {
    id: "blank",
    label: "dms.mockup.new_template_blank",
    hint: "dms.mockup.new_template_blank_hint",
  },
  {
    id: "example",
    label: "dms.mockup.new_template_example",
    hint: "dms.mockup.new_template_example_hint",
  },
] as const satisfies ReadonlyArray<{
  id: MockupTemplate;
  label: string;
  hint: string;
}>;

const { t } = useI18n();
const formId = useId();
const title = ref("");
const template = ref<MockupTemplate>("blank");

watch(open, (isOpen) => {
  if (!isOpen) return;
  title.value = "";
  template.value = "blank";
});

const trimmed = computed(() => title.value.trim());
const canSubmit = computed(() => trimmed.value !== "" && !props.saving);

function submit(): void {
  if (canSubmit.value) {
    emit("submit", { title: trimmed.value, template: template.value });
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('dms.mockup.new_title')"
    :description="t('dms.mockup.new_hint_manual')"
  >
    <template #body>
      <form
        :id="formId"
        class="space-y-4"
        data-dms-mockup-new-modal
        @submit.prevent="submit"
      >
        <UFormField :label="t('dms.mockup.new_title_label')">
          <UInput
            v-model="title"
            class="w-full"
            autofocus
            :maxlength="MAX_TITLE_LENGTH"
            :placeholder="t('dms.mockup.new_title_placeholder')"
            data-dms-mockup-new-title
          />
        </UFormField>
        <div
          role="radiogroup"
          :aria-label="t('dms.mockup.new_template_label')"
          class="grid grid-cols-2 gap-3"
        >
          <button
            v-for="choice in TEMPLATES"
            :key="choice.id"
            type="button"
            role="radio"
            :aria-checked="template === choice.id"
            class="border-default hover:border-primary focus-visible:outline-primary aria-checked:border-primary aria-checked:bg-elevated flex flex-col gap-1 rounded-[var(--dms-radius-card)] border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
            :data-dms-mockup-new-template="choice.id"
            @click="template = choice.id"
          >
            <span class="text-highlighted text-sm font-semibold">
              {{ t(choice.label) }}
            </span>
            <span class="text-muted text-xs">{{ t(choice.hint) }}</span>
          </button>
        </div>
      </form>
    </template>
    <template #footer>
      <div class="flex w-full items-center justify-between gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-sparkles"
          data-dms-mockup-new-assistant
          @click="emit('assistant')"
        >
          {{ t("dms.mockup.new_ask_assistant") }}
        </UButton>
        <div class="flex gap-2">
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
      </div>
    </template>
  </UModal>
</template>
