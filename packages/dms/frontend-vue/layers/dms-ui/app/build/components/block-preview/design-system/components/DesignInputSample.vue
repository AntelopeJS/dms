<script setup lang="ts">
import { computed, shallowRef } from "vue";
import type { JsonValue } from "../../../../../../../dms-core/app/types/json";
import { resolveDataComponent } from "../../../../utils/dataComponent";
import { variantLabel } from "../../../../utils/designComponents";
import { resolveSampleOptions } from "../../../../utils/designInputs";
import { INPUT_ROWS, type SampleState } from "../../../../utils/designRegistry";

/**
 * One input of the Inputs card, in one state: the control the dashboard form
 * draws for its data type, found by its `FormComponents` name, in a field with
 * a label. It is inert, so a click selects its row and never opens it, and
 * nothing it holds asks the network: a relation has its value in its items and
 * a search URL no one calls. Hover and focus come from the wrapper that forces
 * them, invalid from the field's error, disabled from the control's own prop
 * and read-only from the display a read-only form field shows.
 */
const props = defineProps<{ variant: string; state?: SampleState }>();
const { t, te } = useI18n();
const { processI18n } = useTranslation();

const row = computed(() => INPUT_ROWS.get(props.variant));
const label = computed(() => variantLabel("input", props.variant, t, te));
const options = computed(() =>
  resolveSampleOptions(row.value?.options ?? {}, processI18n),
);
const control = computed(() =>
  row.value?.component
    ? resolveDataComponent(
        { componentName: row.value.component, options: options.value },
        resolveDmsComponent,
      )
    : undefined,
);
const value = shallowRef<JsonValue | undefined>(row.value?.value);
const error = computed(() =>
  props.state === "invalid"
    ? t("dms.mockup.design_system.sample_input_error")
    : undefined,
);
</script>

<template>
  <div class="w-full min-w-0" inert>
    <UFormField
      class="w-full"
      :label="label"
      :error="error"
      :ui="{ label: 'first-letter:uppercase' }"
    >
      <DmsDisplayValue
        v-if="state === 'readonly' && row?.type"
        :model-value="row.value"
        :type="row.type"
        :label="label"
        v-bind="options"
      />
      <UInput
        v-else-if="!row?.component"
        class="w-full"
        size="sm"
        icon="i-ph-magnifying-glass"
        :placeholder="t('dms.mockup.design_system.sample_search')"
        :disabled="state === 'disabled'"
      >
        <template #trailing>
          <UKbd value="Esc" size="sm" />
        </template>
      </UInput>
      <Suspense v-else-if="control">
        <Component
          :is="control"
          v-model="value"
          class="w-full"
          :disabled="state === 'disabled'"
          v-bind="options"
        />
        <template #fallback>
          <USkeleton class="h-9 w-full" />
        </template>
      </Suspense>
    </UFormField>
  </div>
</template>
