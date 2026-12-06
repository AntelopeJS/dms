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
  type MockupProblemTarget,
  type MockupWidth,
} from "../../utils/mockup";
import type { MockupProblem } from "../../utils/mockupProblems";
import { useMockupShortcutKeys } from "../../composables/block-preview/useMockupShortcutKeys";
import MockupProblemsHeading from "./MockupProblemsHeading.vue";
import MockupShortcutTip from "./MockupShortcutTip.vue";
import MockupTitle from "./MockupTitle.vue";

const MOCKUPS_PATH = "/mockups";

const WIDTH_ICONS: Record<MockupWidth, string> = {
  desktop: "i-ph-desktop",
  mobile: "i-ph-device-mobile",
};

type MockupView = "pages" | "database";

const props = defineProps<{
  title: string;
  /** What the compiler reports on the spec: issues it cannot build, then warnings. A clean spec has none. */
  problems: readonly MockupProblem[];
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
  problem: [target: MockupProblemTarget];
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
/** The dot on the `⋯` button: red while the spec has errors, amber with warnings only, none when it is clean. */
const problemDot = computed<"error" | "warning" | undefined>(() => {
  if (props.problems.some((problem) => problem.severity === "error")) {
    return "error";
  }
  return props.problems.length ? "warning" : undefined;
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

/** The icon toggles of the two side panels: the right one draws the left one mirrored, and both fill while their panel is open. */
const PANEL_TOGGLES = [
  { side: "left", label: "dms.mockup.edit_panel", shortcut: "left_panel" },
  { side: "right", label: "dms.mockup.inspector", shortcut: "right_panel" },
] as const satisfies readonly {
  side: MockupPanelSide;
  label: string;
  shortcut: MockupShortcutId;
}[];

function isPanelOpen(side: MockupPanelSide): boolean {
  return props.panels[side] && !isPageHidden.value;
}

/** A problem row wraps its message and its location, which a long one would stretch the menu for. */
const PROBLEM_ROW_UI = {
  itemLabel: "whitespace-normal line-clamp-2",
  itemDescription: "whitespace-normal line-clamp-2",
} as const;

/** The group's heading in the menu's own type, 11px sans-serif as written, not the uppercase mono of an eyebrow. */
const PROBLEMS_HEADING_UI = {
  label:
    "gap-0 px-2 pt-1.5 pb-0.5 font-sans text-[11px] font-normal tracking-normal normal-case text-muted",
} as const;

function problemsGroup(): DropdownMenuItem[] {
  const errors = props.problems.filter((p) => p.severity === "error").length;
  const warnings = props.problems.length - errors;
  const counts = [
    errors ? t("dms.mockup.problems_errors", { count: errors }, errors) : "",
    warnings
      ? t("dms.mockup.problems_warnings", { count: warnings }, warnings)
      : "",
  ].filter(Boolean);
  return [
    {
      type: "label",
      label: t("dms.mockup.problems"),
      badge: counts.join(" · "),
      slot: "problems-heading",
      ui: PROBLEMS_HEADING_UI,
      "data-dms-mockup-problems": "",
    },
    ...props.problems.map((problem): DropdownMenuItem => ({
      label: problem.message,
      description: [problem.where, problem.fix].filter(Boolean).join(" · "),
      slot: "problem",
      ui: PROBLEM_ROW_UI,
      severity: problem.severity,
      "data-dms-mockup-problem": problem.severity,
      onSelect: () => emit("problem", problem.target),
    })),
  ];
}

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
  const groups: DropdownMenuItem[][] = props.problems.length
    ? [problemsGroup(), session]
    : [session];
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
  groups.push([
    {
      label: t("dms.mockup.shortcuts_title"),
      icon: "i-ph-keyboard",
      kbds: keysOf("shortcuts"),
      "data-dms-mockup-shortcuts-open": "",
      onSelect: () => emit("shortcuts"),
    },
  ]);
  return groups;
});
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
      <MockupShortcutTip
        v-for="toggle in PANEL_TOGGLES"
        :key="toggle.side"
        :label="t(toggle.label)"
        :shortcut="toggle.shortcut"
      >
        <UButton
          size="sm"
          color="neutral"
          :variant="isPanelOpen(toggle.side) ? 'soft' : 'ghost'"
          :icon="
            isPanelOpen(toggle.side)
              ? 'i-ph-sidebar-simple-fill'
              : 'i-ph-sidebar-simple'
          "
          :ui="{ leadingIcon: toggle.side === 'right' ? '-scale-x-100' : '' }"
          :disabled="isPageHidden"
          :aria-label="t(toggle.label)"
          :aria-pressed="isPanelOpen(toggle.side)"
          :data-dms-mockup-panel-toggle="toggle.side"
          @click="emit('panel', toggle.side)"
        />
      </MockupShortcutTip>
      <MockupShortcutTip :label="t('dms.mockup.more')">
        <UChip
          :show="problemDot !== undefined"
          :color="problemDot"
          size="md"
          inset
          :data-dms-mockup-problem-dot="problemDot"
        >
          <UDropdownMenu
            :items="menuItems"
            :content="{ align: 'end' }"
            :ui="{ content: 'max-h-[70vh] w-96 overflow-y-auto' }"
          >
            <UButton
              size="sm"
              color="neutral"
              :variant="isHistoryOpen ? 'soft' : 'ghost'"
              icon="i-ph-dots-three-bold"
              :aria-label="t('dms.mockup.more')"
              data-dms-mockup-more
            />
            <template #problems-heading-label="{ item }">
              <MockupProblemsHeading :label="item.label" :badge="item.badge" />
            </template>
            <template #problem-leading="{ item }">
              <span
                class="mt-1.5 size-2 shrink-0 self-start rounded-full"
                :class="item.severity === 'error' ? 'bg-error' : 'bg-warning'"
                aria-hidden="true"
              />
            </template>
          </UDropdownMenu>
        </UChip>
      </MockupShortcutTip>
    </div>
  </header>
</template>
