<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { isObjectValue } from "../../utils/json";
import {
  COMPONENT_NAME_PATTERN,
  customSectionOf,
  linkedComponentOf,
  MOCKUP_COMPONENTS_ENDPOINT,
} from "../../utils/mockupComponents";
import { nodeAt, type MockupSpecNode } from "../../utils/mockupSpec";
import { followNode } from "../../composables/block-preview/mockupAdoptedPointer";
import type { MockupSpecEditor } from "../../composables/block-preview/useMockupSpec";
import type { JsonValue } from "../../../../../dms-core/app/types/json";

/**
 * Converts the custom section at `pointer` into a reusable component under
 * the name the developer gives, the component's own for a custom zone linked
 * already: the server writes the component, and the node it answers is
 * handed back to be put in place as any edit, where the section is by then,
 * or dropped when the section is gone. A refusal shows the reason the server
 * gave.
 */
const props = defineProps<{
  editor: Pick<MockupSpecEditor, "spec" | "adoption" | "ownEdit">;
}>();
/** The spec's `pointer` of the section to convert: the dialog is open while it is set. */
const pointer = defineModel<string>("pointer");
const emit = defineEmits<{
  converted: [pointer: string, node: MockupSpecNode];
}>();

const { t } = useI18n();
const { $authFetch } = useAuthFetch();
const { resolveError } = useApiErrorPresenter();
const name = ref("");
const error = ref<string>();
const isSending = ref(false);
let opening = 0;
const sent = ref<string>();
followNode(props.editor.adoption, sent);
followNode(props.editor.ownEdit, sent);

const isOpen = computed(() => pointer.value !== undefined);
const node = computed(() => {
  const spec = props.editor.spec.value;
  return spec && pointer.value ? nodeAt(spec, pointer.value) : undefined;
});
const section = computed(() => customSectionOf(node.value));
const isValid = computed(() => COMPONENT_NAME_PATTERN.test(name.value));

watch(isOpen, () => {
  opening += 1;
  name.value = linkedComponentOf(node.value) ?? "";
  error.value = undefined;
});

async function convert(): Promise<void> {
  if (!node.value || !isValid.value || isSending.value) return;
  sent.value = pointer.value;
  const asked = opening;
  isSending.value = true;
  error.value = undefined;
  try {
    const answer = await $authFetch<JsonValue>(MOCKUP_COMPONENTS_ENDPOINT, {
      method: "POST",
      body: { component: name.value, node: node.value },
    });
    const converted = isObjectValue(answer) ? answer.node : undefined;
    if (!isObjectValue(converted)) throw new Error("no node answered");
    if (asked === opening) pointer.value = undefined;
    if (sent.value) emit("converted", sent.value, converted);
  } catch (cause) {
    if (asked !== opening) return;
    error.value = resolveError(cause, {
      fallbackKey: "dms.mockup.convert_failed",
    })?.message;
  } finally {
    isSending.value = false;
  }
}
</script>

<template>
  <UModal
    :open="isOpen"
    :title="t('dms.mockup.convert_title')"
    @update:open="(open: boolean) => !open && (pointer = undefined)"
  >
    <template #body>
      <form class="space-y-4" data-dms-mockup-convert @submit.prevent="convert">
        <p class="text-muted text-sm">
          {{
            t(
              section === "sketch"
                ? "dms.mockup.convert_hint_sketch"
                : "dms.mockup.convert_hint_composition",
            )
          }}
        </p>
        <UFormField
          :label="t('dms.mockup.convert_name')"
          :help="t('dms.mockup.convert_name_hint')"
          :ui="{
            label: 'text-highlighted text-sm font-medium',
            container: 'mt-1.5',
            help: 'text-muted mt-1.5 text-xs',
          }"
        >
          <UInput
            v-model="name"
            class="font-label w-full"
            autofocus
            placeholder="loyalty-banner"
            data-dms-mockup-convert-name
          />
        </UFormField>
        <p
          v-if="error"
          class="text-error text-sm"
          role="alert"
          data-dms-mockup-convert-error
        >
          {{ error }}
        </p>
        <div class="flex justify-end gap-2">
          <UButton color="neutral" variant="ghost" @click="pointer = undefined">
            {{ t("dms.mockup.convert_cancel") }}
          </UButton>
          <UButton
            type="submit"
            color="primary"
            :disabled="!isValid"
            :loading="isSending"
            data-dms-mockup-convert-submit
          >
            {{ t("dms.mockup.convert_submit") }}
          </UButton>
        </div>
      </form>
    </template>
  </UModal>
</template>
