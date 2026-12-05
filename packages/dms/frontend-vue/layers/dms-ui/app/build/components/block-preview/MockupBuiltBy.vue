<script setup lang="ts">
import { ref, watch } from "vue";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import {
  BUILT_BY_OPTION,
  CUSTOM_COMPONENT_NAME_PATTERN,
} from "../../utils/mockupComponents";

/**
 * The custom component that builds the selected Composition on the real
 * page, where it loads the data a composition cannot: a line naming it, and
 * the field that sets, changes or clears the link.
 */
const props = defineProps<{
  /** The component it is built by, when it names one. */
  component: string | undefined;
  disabled?: boolean;
}>();
const emit = defineEmits<{
  update: [key: string, value: JsonValue | undefined];
}>();

const { t } = useI18n();
const draft = ref(props.component ?? "");
const invalid = ref(false);

watch(
  () => props.component,
  (component) => {
    draft.value = component ?? "";
    invalid.value = false;
  },
);

function commit(): void {
  const name = draft.value.trim();
  invalid.value = name !== "" && !CUSTOM_COMPONENT_NAME_PATTERN.test(name);
  if (invalid.value || name === (props.component ?? "")) return;
  emit("update", BUILT_BY_OPTION, name ? { component: name } : undefined);
}
</script>

<template>
  <div class="space-y-1.5" data-dms-mockup-built-by>
    <p
      v-if="component"
      class="text-muted flex items-center gap-1.5 text-xs"
      data-dms-mockup-built-by-line
    >
      <UIcon name="i-ph-code" class="size-3.5 shrink-0" />
      {{ t("dms.mockup.built_by", { name: component }) }}
    </p>
    <UFormField
      :label="t('dms.mockup.built_by_label')"
      :ui="{ label: 'text-default text-xs font-medium' }"
    >
      <UInput
        v-model="draft"
        class="w-full"
        size="sm"
        placeholder="LoyaltyBanner"
        :disabled="disabled"
        data-dms-mockup-built-by-input
        @change="commit"
      />
    </UFormField>
    <p
      v-if="invalid"
      class="text-error text-xs"
      role="alert"
      data-dms-mockup-built-by-error
    >
      {{ t("dms.mockup.built_by_invalid") }}
    </p>
    <p v-else class="text-dimmed text-xs">
      {{ t("dms.mockup.built_by_help") }}
    </p>
  </div>
</template>
