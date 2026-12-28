<script setup lang="ts">
import { computed } from "vue";
import { useClipboard } from "@vueuse/core";
import { tv } from "../../build/utils/tv";
import { atomTheme } from "../../build/atoms/themeOverride";
import { atomMarker } from "../../build/atoms/marker";

const props = defineProps<{
  value: string;
}>();

const { t } = useI18n();
const { copy, copied } = useClipboard({
  copiedDuring: 1600,
  legacy: true,
});

const label = computed(() =>
  t(copied.value ? "dms.button.copied" : "dms.button.copy"),
);

const theme = tv({
  slots: {
    base: "inline-grid size-7 shrink-0 place-items-center rounded-md p-0 transition-colors",
    leadingIcon: "size-3.75",
  },
  variants: {
    copied: {
      true: { base: "text-success bg-success/10 hover:bg-success/10" },
      false: { base: "text-muted hover:bg-elevated hover:text-highlighted" },
    },
  },
});
const copyButton = atomTheme("copyButton", theme);
const ui = computed(() => copyButton({ copied: copied.value }));
</script>

<template>
  <UButton
    color="neutral"
    variant="ghost"
    :title="label"
    :aria-label="label"
    :class="ui.base()"
    v-bind="atomMarker({ copyButton: 'default' })"
    @click="copy(props.value)"
  >
    <UIcon
      :name="copied ? 'i-ph-check' : 'i-ph-copy'"
      :class="ui.leadingIcon()"
      :aria-hidden="true"
    />
  </UButton>
</template>
