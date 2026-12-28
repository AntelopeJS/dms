<script setup lang="ts">
import type { ChoiceKey } from "@antelopejs/dms-design";
import { computed } from "vue";
import type {
  ComponentsDesign,
  TunerWriter,
} from "../../../../composables/block-preview/useComponentsDesign";
import { choiceSettings, settingsOf } from "../../../../utils/designComponents";
import type { TunerTarget } from "../../../../utils/designTuner";
import { moveRadio, radioTabindex } from "../../../../utils/radioKeys";
import TunerChanged from "./TunerChanged.vue";

/**
 * The named choices of an atom, such as the layout of the sidebar or the
 * style of the active menu item: one radio group per choice, each value
 * written to the whole atom, since a choice compiles to variables and has no
 * narrower reach. A choice the design system sets carries the changed mark
 * that gives it back to its default, the first value.
 */
const props = defineProps<{
  tuning: Pick<ComponentsDesign, "settings" | "catalog">;
  target: TunerTarget;
  writer: TunerWriter;
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const wide = computed(
  () => settingsOf(props.tuning.settings.value, props.target.atom)["*"] ?? {},
);
const choices = computed(() =>
  choiceSettings(props.tuning.catalog(props.target.atom)).map(
    ({ key, values }) => ({
      key,
      values: values.map((value) => ({
        value,
        label: t(`${K}.value_${value}`),
      })),
      current: wide.value[key] ?? values[0],
      isSet: wide.value[key] !== undefined,
    }),
  ),
);

function pick(key: ChoiceKey, value: string | null): void {
  props.writer.pick({ atom: props.target.atom, scope: "*", key, value });
}
</script>

<template>
  <div
    v-for="choice in choices"
    :key="choice.key"
    class="flex flex-col gap-1.5"
    data-dms-tuner-choice
    :data-dms-tuner-choice-key="choice.key"
  >
    <span class="text-muted inline-flex items-center gap-1 text-xs font-medium">
      {{ t(`${K}.tuner.choice_${choice.key}`) }}
      <TunerChanged
        v-if="choice.isSet"
        :label="t(`${K}.tuner.choice_${choice.key}`)"
        @reset="pick(choice.key, null)"
      />
    </span>
    <div
      class="flex flex-wrap gap-1.5"
      role="radiogroup"
      :aria-label="t(`${K}.tuner.choice_${choice.key}`)"
      @keydown="moveRadio"
    >
      <UButton
        v-for="(item, index) in choice.values"
        :key="item.value"
        color="neutral"
        :variant="item.value === choice.current ? 'subtle' : 'outline'"
        size="xs"
        role="radio"
        :label="item.label"
        :aria-checked="item.value === choice.current"
        :tabindex="
          radioTabindex(
            index,
            choice.values.findIndex(({ value }) => value === choice.current),
          )
        "
        :data-dms-tuner-choice-value="item.value"
        @click="pick(choice.key, item.value)"
      />
    </div>
  </div>
</template>
