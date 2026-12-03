<script setup lang="ts">
import { computed } from "vue";
import type { SaveStatusState } from "./SaveStatus.vue";
import { INSTANT_SAVE_BADGE } from "../../build/atoms/badge";
import { atomTheme } from "../../build/atoms/themeOverride";
import { atomMarker } from "../../build/atoms/marker";

interface InstantSaveBadgeProps {
  /**
   * Save activity of the page, for a subtle "just saved" flash: the pill
   * reads "Saving" with a spinning icon while a change is being written,
   * then "Saved instantly" with a tick once it is, and turns red with "Not
   * saved" while a save failed (the control says which). Defaults to `idle`
   * (a lightning bolt and "Saved instantly").
   */
  state?: SaveStatusState;
}

const props = withDefaults(defineProps<InstantSaveBadgeProps>(), {
  state: "idle",
});
const { t } = useI18n();

const ICONS: Record<SaveStatusState, string> = {
  idle: "i-ph-lightning",
  saving: "i-ph-circle-notch",
  saved: "i-ph-check",
  error: "i-ph-warning-circle",
};

const LABELS: Record<SaveStatusState, string> = {
  idle: "dms.save_bar.instant",
  saving: "dms.save_bar.saving",
  saved: "dms.save_bar.instant",
  error: "dms.save_bar.not_saved",
};

const theme = atomTheme("badge", INSTANT_SAVE_BADGE);
const ui = computed(() => theme({ state: props.state }));
</script>

<template>
  <!--
    v2 .cs-instant: the one header pill of every instant-save page (no save
    bar). Rendered through usePageHeaderActions, identical everywhere.
  -->
  <span
    :class="ui.base()"
    v-bind="atomMarker({ badge: 'default' })"
    :title="t('dms.save_bar.instant_hint')"
    :data-state="props.state"
    data-instant-save-badge
  >
    <UIcon :name="ICONS[props.state]" :class="ui.leadingIcon()" />
    {{ t(LABELS[props.state]) }}
  </span>
</template>
