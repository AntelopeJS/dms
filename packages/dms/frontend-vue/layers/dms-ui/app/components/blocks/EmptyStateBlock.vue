<script setup lang="ts">
import { computed } from "vue";
import { DMS_CARD } from "../../build/atoms/card";
import { atomTheme } from "../../build/atoms/themeOverride";
import { atomMarker } from "../../build/atoms/marker";
import type {
  EmptyStateSize,
  EmptyStateVariant,
} from "../empty-state/EmptyState.vue";
import { PLAIN_CODE_LANGUAGE } from "../../build/utils/codeLanguages";
import DmsBlockActions, {
  type BlockAction,
} from "../../build/components/blocks/BlockActions.vue";
import type { Tone } from "#dms-core/app/types/tone";
import { useWatch } from "../../../../dms-core/app/composables/watch/useWatch";
import type { DefaultComponentProps } from "../../../../dms-core/app/types/component";

/** A snippet under the text (interface-dms `EmptyStateCode`). */
interface EmptyStateCode {
  content: string;
  language?: string;
  copy?: boolean;
}

interface EmptyStateBlockProps extends Partial<DefaultComponentProps> {
  title?: string;
  description?: string;
  variant?: EmptyStateVariant;
  icon?: string;
  tone?: Tone;
  /** Hatched panel behind the content. */
  hatched?: boolean;
  size?: EmptyStateSize;
  actions?: BlockAction[];
  /** A snippet between the text and the actions. */
  code?: EmptyStateCode;
  /** Card surface around it; off when it sits inside a Card block. */
  card?: boolean;
}

const props = withDefaults(defineProps<EmptyStateBlockProps>(), {
  title: "",
  description: undefined,
  variant: "no-data",
  icon: undefined,
  tone: undefined,
  hatched: false,
  size: "md",
  actions: () => [],
  code: undefined,
  card: true,
});

useWatch(props.watchActions || [], props.componentId);

const { processI18n } = useTranslation();

const description = computed(() =>
  props.description ? processI18n(props.description) : undefined,
);

const cardUi = atomTheme("card", DMS_CARD)();
</script>

<template>
  <div
    :class="props.card && cardUi.root({ class: 'overflow-hidden' })"
    v-bind="props.card ? atomMarker({ card: 'default' }) : {}"
  >
    <DmsEmptyState
      :title="processI18n(props.title)"
      :description="description"
      :variant="props.variant"
      :icon="props.icon"
      :tone="props.tone"
      :hatched="props.hatched"
      :size="props.size"
    >
      <template v-if="props.code" #content>
        <DmsCodeSnippet
          :code="props.code.content"
          :language="props.code.language ?? PLAIN_CODE_LANGUAGE"
          :copy="props.code.copy ?? true"
        />
      </template>
      <template v-if="props.actions.length" #actions>
        <DmsBlockActions :actions="props.actions" size="sm" />
      </template>
    </DmsEmptyState>
  </div>
</template>
