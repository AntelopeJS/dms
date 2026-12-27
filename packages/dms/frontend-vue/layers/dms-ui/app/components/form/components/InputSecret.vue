<script setup lang="ts">
import { pageRequestUrl } from "../../../build/composables/page/pageUrlValues";
import { useConfirm } from "../../../composables/confirm/useConfirm";
import { FORM_FIELD_SAVED_KEY } from "../../../composables/form/types/field-saved";

interface InputSecretProps {
  id?: string;
  revealable?: boolean;
  copyable?: boolean;
  /** POSTed after a confirmation; answers `{ value }`, the new secret. */
  rotateUrl?: string;
  placeholder?: string;
  disabled?: boolean;
}

interface RotateResponse {
  value: string;
}

const props = defineProps<InputSecretProps>();
const model = defineModel<string | null | undefined>();
const { t } = useI18n();
const toast = useToast();
const { confirm } = useConfirm();
const { $authFetch } = useAuthFetch();
const markFieldSaved = inject(FORM_FIELD_SAVED_KEY, null);

const VISIBLE_TAIL = 4;
const MASK_LENGTH = 22;
const MASK = "•";

const isRevealed = ref(false);
const value = computed(() => model.value ?? "");

const typedValue = ref<string>();
const isMasked = computed(
  () =>
    !isRevealed.value && value.value !== "" && value.value !== typedValue.value,
);
const masked = computed(() => {
  const tail = value.value.slice(-VISIBLE_TAIL);
  const length = Math.min(
    MASK_LENGTH,
    Math.max(value.value.length - tail.length, VISIBLE_TAIL),
  );
  return `${MASK.repeat(length)}${tail}`;
});

function onInput(next: string | number | null | undefined): void {
  typedValue.value = String(next ?? "");
  model.value = typedValue.value;
}

async function rotate(): Promise<void> {
  const url = pageRequestUrl(props.rotateUrl);
  if (!url) return;
  const confirmed = await confirm({
    title: t("dms.form.secret.rotate_title"),
    description: t("dms.form.secret.rotate_description"),
    confirmLabel: t("dms.form.secret.rotate_confirm"),
    color: "warning",
    onConfirm: async () => {
      const response = await $authFetch<RotateResponse>(url, {
        method: "POST",
      });
      model.value = response.value;

      if (props.id) markFieldSaved?.(props.id, response.value);
    },
  });
  if (confirmed) {
    toast.add({ color: "success", title: t("dms.form.secret.rotated") });
  }
}
</script>

<template>
  <div class="flex min-w-0 flex-wrap items-center gap-2">
    <UInput
      :id="props.id"
      :model-value="isMasked ? masked : value"
      :readonly="isMasked"
      :placeholder="props.placeholder"
      :disabled="props.disabled"
      icon="i-ph-key"
      autocomplete="off"
      spellcheck="false"
      class="min-w-0 grow basis-68"
      :ui="{ base: 'font-label text-xs', trailing: 'pe-1' }"
      @update:model-value="onInput"
      @blur="typedValue = undefined"
    >
      <template v-if="props.revealable && value" #trailing>
        <UButton
          :icon="isRevealed ? 'i-ph-eye-slash' : 'i-ph-eye'"
          :aria-label="
            isRevealed ? t('dms.form.secret.hide') : t('dms.form.secret.show')
          "
          :aria-pressed="isRevealed"
          :aria-controls="props.id"
          color="neutral"
          variant="link"
          size="xs"
          square
          @click="isRevealed = !isRevealed"
        />
      </template>
    </UInput>
    <DmsCopyButton v-if="props.copyable && value" :value="value" />
    <UButton
      v-if="pageRequestUrl(props.rotateUrl)"
      icon="i-ph-arrows-clockwise"
      :label="t('dms.form.secret.rotate')"
      color="neutral"
      variant="outline"
      :disabled="props.disabled"
      @click="rotate"
    />
  </div>
</template>
