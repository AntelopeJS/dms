<script setup lang="ts">
import { tv } from "#dms-ui/app/entries/utils/tv";

interface AppearanceOptionTileProps {
  /** Radio group name shared by the tiles of one choice. */
  name: string;
  value: string;
  label: string;
  hint?: string;
  icon?: string;
  /** The tile cannot be picked. */
  disabled?: boolean;
}

const props = defineProps<AppearanceOptionTileProps>();
const selected = defineModel<string>({ required: true });

const theme = tv({
  slots: {
    preview: "overflow-hidden rounded-md ring ring-(--ui-border)",
    icon: "size-4 shrink-0",
  },
});

const ui = computed(() => theme());
const { processI18n } = useTranslation();
</script>

<template>
  <DmsRadioRow
    v-model="selected"
    :name="props.name"
    :value="props.value"
    :disabled="props.disabled"
  >
    <template #media>
      <div :class="ui.preview()">
        <slot name="preview" />
      </div>
    </template>
    <template v-if="props.icon" #leading>
      <UIcon :name="props.icon" :class="ui.icon()" />
    </template>
    <template #label>{{ processI18n(props.label) }}</template>
    <template v-if="props.hint" #description>
      {{ processI18n(props.hint) }}
    </template>
  </DmsRadioRow>
</template>
