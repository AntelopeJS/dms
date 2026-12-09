<script setup lang="ts">
import { computed, ref } from "vue";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";
import { DESIGN_SCHEMES, type DesignScheme } from "../../../utils/designSystem";
import { brandName } from "../../../utils/designSystemView";
import MockupShortcutTip from "../MockupShortcutTip.vue";
import type { DesignStart } from "../../../utils/designImport";
import DesignSeedApply from "./DesignSeedApply.vue";
import DesignSeedModal from "./DesignSeedModal.vue";
import DesignStartList from "./start/DesignStartList.vue";

/**
 * The project's design system as one chip of the floating toolbar, "Aa" with
 * the primary colour's dot; its tooltip and accessible name say the project's
 * name. Its popover keeps apart what this view alone sees, light or dark
 * for the canvas, from what it writes for every page of the project, the
 * primary colour, offers the starting points, and leads to the Design
 * system mode for the rest.
 */
const props = defineProps<{ design: DesignSystem; scheme: DesignScheme }>();
const emit = defineEmits<{
  open: [];
  scheme: [scheme: DesignScheme];
  start: [start: DesignStart];
  logo: [];
}>();
const { t } = useI18n();

const isOpen = ref(false);
const seedHex = ref<string>();
const { snapshot, shown, isEditable } = props.design;
const name = computed(
  () =>
    brandName(snapshot.value?.document) ?? t("dms.mockup.design_system.name"),
);
const primary = computed(() => shown.value?.light["--ui-color-primary-500"]);
const schemes = computed(() =>
  DESIGN_SCHEMES.map((value) => ({
    value,
    icon: value === "dark" ? "i-ph-moon" : "i-ph-sun",
    label: t(`dms.mockup.design_system.scheme_${value}`),
  })),
);
const schemeModel = computed({
  get: () => props.scheme,
  set: (value: string | number | undefined) =>
    emit("scheme", value === "dark" ? "dark" : "light"),
});

function openDesign(): void {
  isOpen.value = false;
  emit("open");
}

function applySeed(hex: string): void {
  isOpen.value = false;
  seedHex.value = hex;
}

function pickStart(start: DesignStart): void {
  isOpen.value = false;
  emit("start", start);
}

function pickLogo(): void {
  isOpen.value = false;
  emit("logo");
}
</script>

<template>
  <UPopover
    v-model:open="isOpen"
    :content="{
      side: 'top',
      align: 'center',
      sideOffset: 10,
      'data-dms-chrome': '',
    }"
  >
    <MockupShortcutTip
      :label="t('dms.mockup.design_system.chip_hint', { name })"
    >
      <UButton
        size="md"
        color="neutral"
        variant="ghost"
        trailing-icon="i-ph-caret-up"
        :loading="!snapshot"
        class="gap-1.5"
        :aria-label="t('dms.mockup.design_system.chip_hint', { name })"
        data-dms-design-chip
      >
        <span class="relative font-serif text-base leading-none font-semibold">
          Aa
          <span
            class="ring-default absolute -end-1 -bottom-0.5 size-2 rounded-full ring-1"
            :style="{ background: primary }"
            aria-hidden="true"
          />
        </span>
      </UButton>
    </MockupShortcutTip>
    <template #content>
      <div class="flex w-72 flex-col gap-4 p-4" data-dms-design-chip-panel>
        <h3 class="text-highlighted text-sm font-semibold">
          {{ t("dms.mockup.design_system.chip_title") }}
        </h3>
        <section class="flex flex-col gap-1.5">
          <p class="text-muted text-xs font-medium">
            {{ t("dms.mockup.design_system.this_view") }}
          </p>
          <DmsSegmentedControl
            v-model="schemeModel"
            :items="schemes"
            size="sm"
            block
            :aria-label="t('dms.mockup.design_system.canvas_scheme')"
          />
        </section>
        <section class="flex flex-col gap-1.5">
          <p class="text-muted text-xs font-medium">
            {{ t("dms.mockup.design_system.every_page") }}
          </p>
          <DesignSeedApply
            :design="design"
            :disabled="!isEditable"
            @apply="applySeed"
          />
        </section>
        <section class="-mx-2 flex flex-col gap-1">
          <p class="text-muted px-2 text-xs font-medium">
            {{ t("dms.mockup.design_system.starts_title") }}
          </p>
          <DesignStartList
            :disabled="!isEditable"
            @logo="pickLogo"
            @pick="pickStart"
          />
        </section>
        <UButton
          color="neutral"
          variant="outline"
          icon="i-ph-palette"
          block
          :label="t('dms.mockup.design_system.open')"
          data-dms-design-open
          @click="openDesign"
        />
      </div>
    </template>
  </UPopover>
  <DesignSeedModal
    v-if="seedHex"
    :design="design"
    :hex="seedHex"
    :scheme="scheme"
    @close="seedHex = undefined"
  />
</template>
