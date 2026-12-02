<script setup lang="ts">
import { computed } from "vue";
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import MockupModeSwitch from "./MockupModeSwitch.vue";
import MockupShortcutTip from "./MockupShortcutTip.vue";
import MockupTitle from "./MockupTitle.vue";

const MOCKUPS_PATH = "/mockups";

/**
 * The editor's top bar, three zones on one line: where the editor is (back
 * to the mockups, the mockup's name, its health), the mode switch in the
 * middle, and what comes next (Preview, History, the panels, Build it). The
 * canvas's own tools float at the bottom of the canvas. Outside Pages, the
 * Pages controls stay in place, disabled, so the bar does not move.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();

const { t } = useI18n();
const {
  mode,
  isPreviewing,
  title,
  health,
  isConnected,
  isOverview,
  panels,
  history,
  editing,
  runs,
  build,
  showsShortcuts,
} = props.workbench;
const isPages = computed(() => mode.value === "pages");
const hasPanels = computed(() => isPages.value && !isOverview.value);
</script>

<template>
  <header
    class="border-default bg-default grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b px-3 py-2"
    data-dms-mockup-topbar
  >
    <div class="flex min-w-0 items-center gap-2">
      <MockupShortcutTip :label="t('dms.mockup.back_hint')">
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-arrow-left"
          :to="MOCKUPS_PATH"
          data-dms-mockup-back
        >
          {{ t("dms.mockup.back") }}
        </UButton>
      </MockupShortcutTip>
      <MockupShortcutTip
        :label="t('dms.mockup.edit_panel')"
        shortcut="left_panel"
      >
        <UButton
          size="sm"
          color="neutral"
          :variant="panels.open.value.left && hasPanels ? 'soft' : 'ghost'"
          icon="i-ph-sidebar-simple"
          :disabled="!hasPanels"
          :aria-label="t('dms.mockup.edit_panel')"
          :aria-pressed="panels.open.value.left"
          data-dms-mockup-panel-toggle="left"
          @click="panels.toggle('left')"
        />
      </MockupShortcutTip>
      <MockupTitle
        :title="title"
        @rename="editing.edit({ kind: 'setTitle', title: $event })"
      />
      <MockupShortcutTip :label="t('dms.mockup.health.hint')">
        <UButton
          size="sm"
          :color="health.count.value ? 'warning' : 'success'"
          variant="subtle"
          class="shrink-0"
          :icon="health.count.value ? 'i-ph-warning' : 'i-ph-check-circle'"
          :aria-pressed="health.isOpen.value"
          data-dms-mockup-health
          @click="health.isOpen.value = !health.isOpen.value"
        >
          {{ t("dms.mockup.health.count", { count: health.count.value }) }}
        </UButton>
      </MockupShortcutTip>
      <span
        v-if="!isConnected"
        class="text-muted truncate text-xs"
        data-dms-mockup-disconnected
      >
        {{ t("dms.mockup.disconnected") }}
      </span>
    </div>
    <MockupModeSwitch v-model="mode" />
    <div class="flex min-w-0 items-center justify-end gap-1">
      <MockupShortcutTip
        :label="t('dms.mockup.preview_hint')"
        shortcut="preview"
      >
        <UButton
          size="sm"
          color="neutral"
          :variant="isPreviewing ? 'soft' : 'ghost'"
          icon="i-ph-play"
          :disabled="isOverview || !isPages"
          :aria-pressed="isPreviewing"
          data-dms-mockup-preview-toggle
          @click="isPreviewing = !isPreviewing"
        >
          {{ t("dms.mockup.preview") }}
        </UButton>
      </MockupShortcutTip>
      <MockupShortcutTip :label="t('dms.mockup.history_hint')">
        <UButton
          size="sm"
          color="neutral"
          :variant="history.isOpen.value && isPages ? 'soft' : 'ghost'"
          icon="i-ph-clock-counter-clockwise"
          :disabled="!isPages"
          :aria-label="t('dms.mockup.history')"
          :aria-pressed="history.isOpen.value"
          data-dms-mockup-history
          @click="history.toggle()"
        />
      </MockupShortcutTip>
      <MockupShortcutTip
        :label="t('dms.mockup.shortcuts_title')"
        shortcut="shortcuts"
      >
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-keyboard"
          :aria-label="t('dms.mockup.shortcuts_title')"
          data-dms-mockup-shortcuts-open
          @click="showsShortcuts = true"
        />
      </MockupShortcutTip>
      <MockupShortcutTip
        :label="
          t(
            runs.isRunning('build')
              ? 'dms.mockup.run_hint'
              : 'dms.mockup.build_hint',
          )
        "
      >
        <UButton
          size="sm"
          color="primary"
          icon="i-ph-hammer"
          data-dms-mockup-build
          @click="build()"
        >
          {{
            t(
              runs.isRunning("build")
                ? "dms.mockup.build_running"
                : "dms.mockup.build",
            )
          }}
        </UButton>
      </MockupShortcutTip>
      <MockupShortcutTip
        :label="t('dms.mockup.inspector')"
        shortcut="right_panel"
      >
        <UButton
          size="sm"
          color="neutral"
          :variant="panels.open.value.right && hasPanels ? 'soft' : 'ghost'"
          icon="i-ph-sidebar-simple"
          class="-scale-x-100"
          :disabled="!hasPanels"
          :aria-label="t('dms.mockup.inspector')"
          :aria-pressed="panels.open.value.right"
          data-dms-mockup-panel-toggle="right"
          @click="panels.toggle('right')"
        />
      </MockupShortcutTip>
    </div>
  </header>
</template>
