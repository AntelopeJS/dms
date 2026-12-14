<script setup lang="ts">
import { computed, watch, type VNode } from "vue";
import type { DesignHealth } from "../../composables/block-preview/useDesignHealth";
import type { DrawerLayout } from "../../composables/block-preview/useDrawerLayout";
import type { MockupShortcutId } from "../../utils/mockupShortcuts";
import MockupDrawer from "./MockupDrawer.vue";
import MockupHealthPanel from "./MockupHealthPanel.vue";

/**
 * The right-hand drawer of any mode of the mockup editor. It holds the
 * mode's own panel in its default slot, and Health in its place while Health
 * is open, under Health's own labels. Health opening unfolds the drawer, a
 * drawer mounting while Health is open included.
 */
const props = defineProps<{
  health: DesignHealth;
  layout: DrawerLayout;
  /** What the open drawer is named, while Health is closed. */
  label: string;
  /** What the rail's button is named while folded, while Health is closed. */
  openLabel: string;
  /** What the rail's button is named while open, while Health is closed. */
  closeLabel: string;
  /** The icon of the rail's tile, while Health is closed. */
  icon: string;
  /** The name written vertically on the rail, while Health is closed. */
  shortLabel: string;
  /** The shortcut shown in the rail's tooltip. */
  shortcut?: MockupShortcutId;
}>();
defineSlots<{
  /** The mode's own panel. */
  default: () => VNode[];
}>();

const { t } = useI18n();
const isHealthOpen = computed(() => props.health.isOpen.value);
const names = computed(() => {
  if (!isHealthOpen.value) {
    return {
      label: props.label,
      openLabel: props.openLabel,
      closeLabel: props.closeLabel,
      icon: props.icon,
      shortLabel: props.shortLabel,
    };
  }
  const title = t("dms.mockup.health.title", {
    count: props.health.count.value,
  });
  return {
    label: title,
    openLabel: title,
    closeLabel: t("dms.mockup.health.hide"),
    icon: "i-ph-heartbeat",
    shortLabel: title,
  };
});

const { collapsed } = props.layout;
watch(
  isHealthOpen,
  (isOpen) => {
    if (isOpen) collapsed.value = false;
  },
  { immediate: true },
);
</script>

<template>
  <MockupDrawer
    side="right"
    :layout="layout"
    :label="names.label"
    :open-label="names.openLabel"
    :close-label="names.closeLabel"
    :icon="names.icon"
    :short-label="names.shortLabel"
    :shortcut="shortcut"
    :resize-label="t('dms.mockup.panel_resize')"
  >
    <MockupHealthPanel v-if="isHealthOpen" :health="health" />
    <slot v-else />
  </MockupDrawer>
</template>
