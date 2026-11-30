<script setup lang="ts">
import { computed } from "vue";
import type {
  MockupPanelSide,
  MockupPanelsOpen,
} from "../../composables/block-preview/useMockupPanels";
import type { PdfProgress } from "../../composables/block-preview/useMockupPdfExport";
import { MOCKUP_WIDTH_OPTIONS, type MockupWidth } from "../../utils/mockup";
import MockupShortcutTip from "./MockupShortcutTip.vue";
import MockupTitle from "./MockupTitle.vue";

const WIDTH_ICONS: Record<MockupWidth, string> = {
  desktop: "i-ph-desktop",
  mobile: "i-ph-device-mobile",
};

const MOCKUPS_PATH = "/mockups";

const props = defineProps<{
  title: string;
  canUndo: boolean;
  canRedo: boolean;
  /** How many issues the spec has: errors, which the compiler cannot build. */
  issueCount: number;
  /** How many warnings the compiler gave the spec, which a clean spec has none of. */
  warningCount: number;
  isConnected: boolean;
  /** Whether the page has live routes to read: the Real data switch shows only then. */
  hasRealData: boolean;
  panels: MockupPanelsOpen;
  /** Whether the version history panel is open. */
  isHistoryOpen: boolean;
  /** Whether the mockup lists the `saas` module: the Single-tenant / SaaS toggle shows only then. */
  hasSaas: boolean;
  /** Whether the Overview is on screen in place of a page. */
  isOverview: boolean;
  /** Whether the mockup has a data model to explore: the Database button shows only then. */
  hasDatabase: boolean;
  /** Whether the DB explorer is on screen over the canvas. */
  isDatabaseOpen: boolean;
  /** Whether the assistant builds the mockup now: "Build it" then leads to its conversation. */
  isBuilding: boolean;
  /** Whether the PDF export runs now. */
  isExporting: boolean;
  /** How far the running PDF export is, once its job answered. */
  exportProgress?: PdfProgress;
}>();
const width = defineModel<MockupWidth>("width", { required: true });
const realData = defineModel<boolean>("realData", { required: true });
const isPlacing = defineModel<boolean>("placing", { required: true });
const isPreviewing = defineModel<boolean>("previewing", { required: true });
const isSaas = defineModel<boolean>("saas", { required: true });
const emit = defineEmits<{
  undo: [];
  redo: [];
  build: [];
  export: [];
  panel: [side: MockupPanelSide];
  rename: [title: string];
  shortcuts: [];
  history: [];
  database: [];
}>();

const { t } = useI18n();
const exportLabel = computed(() => {
  const progress = props.exportProgress;
  if (!props.isExporting) return t("dms.mockup.export_pdf");
  if (progress === undefined) return t("dms.mockup.export_pdf_running");
  if (progress.drawn < progress.total)
    return t("dms.mockup.export_pdf_progress", { ...progress });
  return t("dms.mockup.export_pdf_printing");
});
/** Whether no page is on screen to edit, comment on or preview: the Overview, or the DB explorer over it. */
const isPageHidden = computed(() => props.isOverview || props.isDatabaseOpen);
/** Issues are errors; a spec with warnings only is not clean yet either, so its issues badge is not green. */
const issueColor = computed(() => {
  if (props.issueCount) return "error";
  return props.warningCount ? "neutral" : "success";
});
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
        :variant="panels.left && !isPageHidden ? 'soft' : 'ghost'"
        icon="i-ph-sidebar-simple"
        :disabled="isPageHidden"
        :aria-label="t('dms.mockup.edit_panel')"
        :aria-pressed="panels.left"
        data-dms-mockup-panel-toggle="left"
        @click="emit('panel', 'left')"
      />
    </MockupShortcutTip>
    <MockupTitle :title="title" @rename="emit('rename', $event)" />
    <UBadge
      :color="issueColor"
      variant="subtle"
      size="sm"
      data-dms-mockup-issue-count
    >
      {{ t("dms.mockup.issues", { count: issueCount }) }}
    </UBadge>
    <UBadge
      v-if="warningCount"
      color="warning"
      variant="subtle"
      size="sm"
      data-dms-mockup-warning-count
    >
      {{ t("dms.mockup.warnings", { count: warningCount }) }}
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
            @click="emit('undo')"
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
            @click="emit('redo')"
          />
        </MockupShortcutTip>
      </div>
      <div class="flex gap-0.5">
        <MockupShortcutTip
          v-if="!isPageHidden"
          :label="t('dms.mockup.preview_hint')"
          shortcut="preview"
        >
          <UButton
            size="sm"
            color="neutral"
            :variant="isPreviewing ? 'soft' : 'ghost'"
            icon="i-ph-play"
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
            :disabled="isDatabaseOpen"
            :aria-pressed="isPlacing"
            data-dms-mockup-comment
            @click="isPlacing = !isPlacing"
          >
            {{ t("dms.mockup.comment") }}
          </UButton>
        </MockupShortcutTip>
      </div>
      <MockupShortcutTip
        v-if="hasDatabase"
        :label="t('dms.mockup.database_hint')"
      >
        <UButton
          size="sm"
          color="neutral"
          :variant="isDatabaseOpen ? 'soft' : 'ghost'"
          icon="i-ph-database"
          :aria-pressed="isDatabaseOpen"
          data-dms-mockup-database-toggle
          @click="emit('database')"
        >
          {{ t("dms.mockup.database") }}
        </UButton>
      </MockupShortcutTip>
      <MockupShortcutTip :label="t('dms.mockup.history_hint')">
        <UButton
          size="sm"
          color="neutral"
          :variant="isHistoryOpen ? 'soft' : 'ghost'"
          icon="i-ph-clock-counter-clockwise"
          :aria-pressed="isHistoryOpen"
          data-dms-mockup-history
          @click="emit('history')"
        >
          {{ t("dms.mockup.history") }}
        </UButton>
      </MockupShortcutTip>
      <div
        v-if="hasSaas"
        class="border-default flex gap-0.5 rounded-full border p-0.5"
        role="group"
        :aria-label="t('dms.mockup.tenancy')"
        data-dms-mockup-tenancy
      >
        <UButton
          v-for="saas in [false, true]"
          :key="String(saas)"
          size="xs"
          color="neutral"
          class="rounded-full"
          :variant="saas === isSaas ? 'soft' : 'ghost'"
          :aria-pressed="saas === isSaas"
          :data-dms-mockup-tenancy-mode="saas ? 'saas' : 'single'"
          @click="isSaas = saas"
        >
          {{
            t(saas ? "dms.mockup.tenancy_saas" : "dms.mockup.tenancy_single")
          }}
        </UButton>
      </div>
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
        v-if="!isPageHidden"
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
          @click="emit('shortcuts')"
        />
      </MockupShortcutTip>
      <MockupShortcutTip :label="t('dms.mockup.export_pdf_hint')">
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-file-pdf"
          :loading="isExporting"
          data-dms-mockup-export-pdf
          @click="emit('export')"
        >
          {{ exportLabel }}
        </UButton>
      </MockupShortcutTip>
      <MockupShortcutTip
        :label="t(isBuilding ? 'dms.mockup.run_hint' : 'dms.mockup.build_hint')"
      >
        <UButton
          size="sm"
          color="primary"
          icon="i-ph-hammer"
          data-dms-mockup-build
          @click="emit('build')"
        >
          {{ t(isBuilding ? "dms.mockup.build_running" : "dms.mockup.build") }}
        </UButton>
      </MockupShortcutTip>
      <MockupShortcutTip
        :label="t('dms.mockup.inspector')"
        shortcut="right_panel"
      >
        <UButton
          size="sm"
          color="neutral"
          :variant="panels.right && !isPageHidden ? 'soft' : 'ghost'"
          icon="i-ph-sidebar-simple"
          class="-scale-x-100"
          :disabled="isPageHidden"
          :aria-label="t('dms.mockup.inspector')"
          :aria-pressed="panels.right"
          data-dms-mockup-panel-toggle="right"
          @click="emit('panel', 'right')"
        />
      </MockupShortcutTip>
    </div>
  </header>
</template>
