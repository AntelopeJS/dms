<script setup lang="ts">
import { computed } from "vue";
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import { MOCKUP_WIDTH_OPTIONS, type MockupWidth } from "../../utils/mockup";
import MockupShortcutTip from "./MockupShortcutTip.vue";
import MockupTitle from "./MockupTitle.vue";

const WIDTH_ICONS: Record<MockupWidth, string> = {
  desktop: "i-ph-desktop",
  mobile: "i-ph-device-mobile",
};

const MOCKUPS_PATH = "/mockups";

/**
 * The workbench's top bar: back to the mockups, the edit panel, the title and
 * its issues, then undo and redo, Preview, Comment, the version history, Real
 * data when the page has live routes, the width, the shortcuts, "Build it" and
 * the inspector.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();

const { t } = useI18n();
const {
  width,
  realData,
  hasRealData,
  isPreviewing,
  title,
  issues,
  isConnected,
  isOverview,
  panels,
  history,
  editor,
  editing,
  canEdit,
  shortcuts,
  runs,
  build,
  showsShortcuts,
} = props.workbench;
const { isPlacing } = props.workbench.pins;
const canUndo = computed(() => editor.canUndo.value && canEdit.value);
const canRedo = computed(() => editor.canRedo.value && canEdit.value);
</script>

<template>
  <header
    class="border-default bg-default flex flex-wrap items-center gap-2 border-b px-3 py-2"
    data-dms-mockup-topbar
  >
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
        :variant="panels.open.value.left && !isOverview ? 'soft' : 'ghost'"
        icon="i-ph-sidebar-simple"
        :disabled="isOverview"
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
    <UBadge
      :color="issues.length ? 'warning' : 'success'"
      variant="subtle"
      size="sm"
      data-dms-mockup-issue-count
    >
      {{ t("dms.mockup.issues", { count: issues.length }) }}
    </UBadge>
    <span
      v-if="!isConnected"
      class="text-muted text-xs"
      data-dms-mockup-disconnected
    >
      {{ t("dms.mockup.disconnected") }}
    </span>
    <div class="ms-auto flex flex-wrap items-center gap-2">
      <div class="flex gap-0.5">
        <MockupShortcutTip :label="t('dms.mockup.undo')" shortcut="undo">
          <UButton
            size="sm"
            color="neutral"
            variant="ghost"
            icon="i-ph-arrow-counter-clockwise"
            :disabled="!canUndo"
            :aria-label="t('dms.mockup.undo')"
            data-dms-mockup-undo
            @click="shortcuts.undo()"
          />
        </MockupShortcutTip>
        <MockupShortcutTip :label="t('dms.mockup.redo')" shortcut="redo">
          <UButton
            size="sm"
            color="neutral"
            variant="ghost"
            icon="i-ph-arrow-clockwise"
            :disabled="!canRedo"
            :aria-label="t('dms.mockup.redo')"
            data-dms-mockup-redo
            @click="shortcuts.redo()"
          />
        </MockupShortcutTip>
      </div>
      <div class="flex gap-0.5">
        <MockupShortcutTip
          :label="t('dms.mockup.preview_hint')"
          shortcut="preview"
        >
          <UButton
            size="sm"
            color="neutral"
            :variant="isPreviewing ? 'soft' : 'ghost'"
            icon="i-ph-play"
            :disabled="isOverview"
            :aria-pressed="isPreviewing"
            data-dms-mockup-preview-toggle
            @click="isPreviewing = !isPreviewing"
          >
            {{ t("dms.mockup.preview") }}
          </UButton>
        </MockupShortcutTip>
        <MockupShortcutTip
          :label="t('dms.mockup.comment_hint')"
          shortcut="comment"
        >
          <UButton
            size="sm"
            color="neutral"
            :variant="isPlacing ? 'soft' : 'ghost'"
            icon="i-ph-chat-circle-dots"
            :disabled="isPreviewing"
            :aria-pressed="isPlacing"
            data-dms-mockup-comment
            @click="isPlacing = !isPlacing"
          >
            {{ t("dms.mockup.comment") }}
          </UButton>
        </MockupShortcutTip>
      </div>
      <MockupShortcutTip :label="t('dms.mockup.history_hint')">
        <UButton
          size="sm"
          color="neutral"
          :variant="history.isOpen.value ? 'soft' : 'ghost'"
          icon="i-ph-clock-counter-clockwise"
          :aria-pressed="history.isOpen.value"
          data-dms-mockup-history
          @click="history.toggle()"
        >
          {{ t("dms.mockup.history") }}
        </UButton>
      </MockupShortcutTip>
      <MockupShortcutTip
        v-if="hasRealData"
        :label="t('dms.mockup.real_data_hint')"
      >
        <USwitch
          v-model="realData"
          size="sm"
          :label="t('dms.mockup.real_data')"
          data-dms-mockup-real-data
        />
      </MockupShortcutTip>
      <div
        v-if="!isOverview"
        class="border-default flex gap-0.5 rounded-md border p-0.5"
        role="group"
        :aria-label="t('dms.mockup.width')"
      >
        <MockupShortcutTip
          v-for="option in MOCKUP_WIDTH_OPTIONS"
          :key="option"
          :label="t(`dms.mockup.width_${option}`)"
        >
          <UButton
            size="xs"
            color="neutral"
            :variant="option === width ? 'soft' : 'ghost'"
            :icon="WIDTH_ICONS[option]"
            :aria-label="t(`dms.mockup.width_${option}`)"
            :aria-pressed="option === width"
            data-dms-mockup-width
            @click="width = option"
          />
        </MockupShortcutTip>
      </div>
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
          :variant="panels.open.value.right && !isOverview ? 'soft' : 'ghost'"
          icon="i-ph-sidebar-simple"
          class="-scale-x-100"
          :disabled="isOverview"
          :aria-label="t('dms.mockup.inspector')"
          :aria-pressed="panels.open.value.right"
          data-dms-mockup-panel-toggle="right"
          @click="panels.toggle('right')"
        />
      </MockupShortcutTip>
    </div>
  </header>
</template>
