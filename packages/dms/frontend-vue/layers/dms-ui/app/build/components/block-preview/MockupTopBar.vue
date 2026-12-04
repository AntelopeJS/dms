<script setup lang="ts">
import { computed } from "vue";
import type { DropdownMenuItem } from "@nuxt/ui";
import SegmentedControl from "../../../components/segmented/SegmentedControl.vue";
import type {
  MockupPanelSide,
  MockupPanelsOpen,
} from "../../composables/block-preview/useMockupPanels";
import type { MockupShortcutId } from "../../utils/mockupShortcuts";
import type { PdfProgress } from "../../composables/block-preview/useMockupPdfExport";
import {
  MOCKUP_WIDTH_OPTIONS,
  type MockupWarning,
  type MockupWidth,
} from "../../utils/mockup";
import { useMockupShortcutKeys } from "../../composables/block-preview/useMockupShortcutKeys";
import MockupShortcutTip from "./MockupShortcutTip.vue";
import MockupTitle from "./MockupTitle.vue";
import MockupWarningsMenu from "./MockupWarningsMenu.vue";

const MOCKUPS_PATH = "/mockups";

const WIDTH_ICONS: Record<MockupWidth, string> = {
  desktop: "i-ph-desktop",
  mobile: "i-ph-device-mobile",
};

type MockupView = "pages" | "database";

const props = defineProps<{
  title: string;
  /** How many issues the spec has: errors, which the compiler cannot build. */
  issueCount: number;
  /** The warnings the compiler gave the spec, which a clean spec has none of. */
  warnings: readonly MockupWarning[];
  isConnected: boolean;
  /** Whether the page has live routes to read: the Real data item acts only then, and is drawn off and disabled otherwise. */
  hasRealData: boolean;
  panels: MockupPanelsOpen;
  /** Whether the version history panel is open. */
  isHistoryOpen: boolean;
  /** Whether the Overview is on screen in place of a page. */
  isOverview: boolean;
  /** Whether the mockup has a data model to explore: the Database segment is enabled only then. */
  hasDatabase: boolean;
  /** Whether the DB explorer is on screen over the canvas. */
  isDatabaseOpen: boolean;
  /** Whether the assistant builds the mockup now: "Build it" then leads to its conversation. */
  isBuilding: boolean;
  /** Whether the PDF export runs now. */
  isExporting: boolean;
  /** How far the running PDF export is, once its job answered. */
  exportProgress?: PdfProgress;
  /** Whether the open page links to a built page: Sync from build shows only then. */
  canSync: boolean;
  /** Whether the open page is being synced from its built page now. */
  isSyncing: boolean;
}>();
const width = defineModel<MockupWidth>("width", { required: true });
const realData = defineModel<boolean>("realData", { required: true });
const isPreviewing = defineModel<boolean>("previewing", { required: true });
const emit = defineEmits<{
  build: [];
  export: [];
  sync: [];
  panel: [side: MockupPanelSide];
  rename: [title: string];
  shortcuts: [];
  history: [];
  database: [];
  warning: [warning: MockupWarning];
}>();

const { t } = useI18n();
const { keysOf } = useMockupShortcutKeys();
const exportLabel = computed(() => {
  const progress = props.exportProgress;
  if (!props.isExporting) return t("dms.mockup.export_pdf");
  if (progress === undefined) return t("dms.mockup.export_pdf_running");
  if (progress.drawn < progress.total)
    return t("dms.mockup.export_pdf_progress", { ...progress });
  return t("dms.mockup.export_pdf_printing");
});
/** Whether no page is on screen to preview or size: the Overview, or the DB explorer over it. */
const isPageHidden = computed(() => props.isOverview || props.isDatabaseOpen);
/** Issues are errors; a spec with warnings only is not clean yet either, so its issues badge is not green. */
const issueColor = computed(() => {
  if (props.issueCount) return "error";
  return props.warnings.length ? "neutral" : "success";
});

const viewItems = computed(() => [
  { label: t("dms.mockup.view_pages"), value: "pages" satisfies MockupView },
  {
    label: t("dms.mockup.view_database"),
    value: "database" satisfies MockupView,
    disabled: !props.hasDatabase,
  },
]);
const view = computed<MockupView>({
  get: () => (props.isDatabaseOpen ? "database" : "pages"),
  set: (next) => {
    if ((next === "database") !== props.isDatabaseOpen) emit("database");
  },
});

const menuItems = computed<DropdownMenuItem[][]>(() => {
  const session: DropdownMenuItem[] = [
    {
      label: t("dms.mockup.history"),
      icon: "i-ph-clock-counter-clockwise",
      "data-dms-mockup-history": "",
      onSelect: () => emit("history"),
    },
  ];
  session.push({
    type: "checkbox",
    label: t("dms.mockup.real_data"),
    icon: "i-ph-database",
    checked: props.hasRealData && realData.value,
    disabled: !props.hasRealData,
    onUpdateChecked: (checked: boolean) => {
      realData.value = checked;
    },
  });
  const groups: DropdownMenuItem[][] = [session];
  if (!isPageHidden.value) {
    groups.push(
      MOCKUP_WIDTH_OPTIONS.map((option): DropdownMenuItem => ({
        type: "checkbox",
        label: t(`dms.mockup.width_${option}`),
        icon: WIDTH_ICONS[option],
        checked: width.value === option,
        onUpdateChecked: () => {
          width.value = option;
        },
      })),
    );
  }
  groups.push(
    [
      {
        label: t("dms.mockup.shortcuts_title"),
        icon: "i-ph-keyboard",
        kbds: keysOf("shortcuts"),
        "data-dms-mockup-shortcuts-open": "",
        onSelect: () => emit("shortcuts"),
      },
    ],
    [
      panelItem("left", t("dms.mockup.edit_panel"), "left_panel"),
      panelItem("right", t("dms.mockup.inspector"), "right_panel"),
    ],
  );
  return groups;
});

function panelItem(
  side: MockupPanelSide,
  label: string,
  shortcut: MockupShortcutId,
): DropdownMenuItem {
  return {
    type: "checkbox",
    label,
    kbds: keysOf(shortcut),
    icon: "i-ph-sidebar-simple",
    checked: props.panels[side] && !isPageHidden.value,
    disabled: isPageHidden.value,
    onUpdateChecked: () => emit("panel", side),
  };
}
</script>

<template>
  <header
    class="border-default bg-default grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b px-3 py-2"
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
      <span class="text-dimmed" aria-hidden="true">/</span>
      <MockupTitle :title="title" @rename="emit('rename', $event)" />
      <UBadge
        :color="issueColor"
        variant="subtle"
        size="sm"
        data-dms-mockup-issue-count
      >
        {{ t("dms.mockup.issues", { count: issueCount }) }}
      </UBadge>
      <MockupWarningsMenu
        v-if="warnings.length"
        :warnings="warnings"
        @select="emit('warning', $event)"
      />
      <span
        v-if="!isConnected"
        class="text-muted text-xs"
        data-dms-mockup-disconnected
      >
        {{ t("dms.mockup.disconnected") }}
      </span>
    </div>
    <div data-dms-mockup-view>
      <SegmentedControl
        v-model="view"
        :items="viewItems"
        :aria-label="t('dms.mockup.view')"
      />
    </div>
    <div class="flex items-center justify-end gap-2">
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
      <MockupShortcutTip v-if="canSync" :label="t('dms.mockup.resync_hint')">
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-arrows-clockwise"
          :disabled="isSyncing"
          :loading="isSyncing"
          data-dms-mockup-sync-build
          @click="emit('sync')"
        >
          {{ t("dms.mockup.resync") }}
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
      <MockupShortcutTip :label="t('dms.mockup.more')">
        <UDropdownMenu :items="menuItems" :content="{ align: 'end' }">
          <UButton
            size="sm"
            color="neutral"
            :variant="isHistoryOpen ? 'soft' : 'ghost'"
            icon="i-ph-dots-three-bold"
            :aria-label="t('dms.mockup.more')"
            data-dms-mockup-more
          />
        </UDropdownMenu>
      </MockupShortcutTip>
    </div>
  </header>
</template>
