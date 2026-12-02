<script setup lang="ts">
import { computed } from "vue";
import DmsSegmentedControl from "../../../components/segmented/SegmentedControl.vue";
import { MOCKUP_MODES, type MockupMode } from "../../utils/mockupModes";

const MODE_ICONS: Record<MockupMode, string> = {
  pages: "i-ph-browsers",
  design: "i-ph-palette",
};

/** The top bar's switch between the editor's modes: Pages, then Design system. */
const mode = defineModel<MockupMode>({ required: true });
const { t } = useI18n();

const items = computed(() =>
  MOCKUP_MODES.map((value) => ({
    value,
    icon: MODE_ICONS[value],
    label: t(`dms.mockup.mode_${value}`),
  })),
);
const picked = computed({
  get: () => mode.value,
  set: (value: string | number | undefined) => {
    const next = MOCKUP_MODES.find((candidate) => candidate === value);
    if (next) mode.value = next;
  },
});
</script>

<template>
  <DmsSegmentedControl
    v-model="picked"
    :items="items"
    size="md"
    :aria-label="t('dms.mockup.mode')"
    data-dms-mockup-mode-switch
  />
</template>
