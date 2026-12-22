<script setup lang="ts">
import { computed } from "vue";
import { useMediaQuery } from "@vueuse/core";
import type { DropdownMenuItem } from "@nuxt/ui";
import { useHydrated } from "#dms-core/app/entries/composables/useHydrated";
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import { MOCKUP_WIDTH_OPTIONS, type MockupWidth } from "../../utils/mockup";
import type { MockupMode } from "../../utils/mockupModes";
import type { MockupShortcutId } from "../../utils/mockupShortcuts";
import { useMockupShortcutKeys } from "../../composables/block-preview/useMockupShortcutKeys";
import { STUDIO_PATH } from "../../utils/mockupLinks";
import StudioHeader from "../studio/StudioHeader.vue";
import MockupBuildSummary from "./MockupBuildSummary.vue";
import MockupBuiltSyncStatus from "./MockupBuiltSyncStatus.vue";
import MockupShortcutTip from "./MockupShortcutTip.vue";
import MockupTitle from "./MockupTitle.vue";

const WIDTH_ICONS: Record<MockupWidth, string> = {
  desktop: "i-ph-desktop",
  mobile: "i-ph-device-mobile",
};

/** What the switch in the middle shows: a mode of the editor, or the DB explorer over the Pages canvas. The build page is none of its segments. */
type MockupView = "pages" | "database" | MockupMode;

const props = defineProps<{ workbench: MockupWorkbench }>();

const { t } = useI18n();
const { keysOf, hintOf } = useMockupShortcutKeys();
const {
  mode,
  width,
  isPreviewing,
  title,
  health,
  isConnected,
  isOverview,
  isPageOpen,
  closePage,
  history,
  editing,
  database,
  pdf,
  customerExport,
  customerImport,
  isReadOnly,
  runs,
  building,
  copy,
  showsShortcuts,
  showsAgent,
  components,
  syncBuild,
} = props.workbench;
const fitsSearchField = useMediaQuery("(min-width: 1536px)");
const hydrated = useHydrated();
/** The search shows as a field from 1536 px, and as its bare magnifier below it. The server has no window and draws the field, so the render that hydrates it draws the field too. */
const isWide = computed(() => !hydrated.value || fitsSearchField.value);
const searchHint = computed(() => hintOf("search"));
/** The field of the search as the dashboard's sidebar draws its own, its width and label the bar's. */
const SEARCH_UI = {
  base: "gap-2",
  leadingIcon: "size-3.75",
  trailing:
    "[&>kbd]:border-accented [&>kbd]:text-muted [&>kbd]:h-5 [&>kbd]:rounded-sm [&>kbd]:border-thin [&>kbd]:border-b-thick [&>kbd]:bg-(--ui-bg) [&>kbd]:px-1.25 [&>kbd]:text-2xs [&>kbd]:font-medium [&>kbd]:tracking-normal [&>kbd]:whitespace-nowrap [&>kbd]:ring-0",
} as const;
const isBuilding = computed(
  () => building.isRunning.value || runs.isRunning("build"),
);
const buildMenuItems = computed<DropdownMenuItem[][]>(() => [
  [
    {
      label: t("dms.mockup.agent_copy_prompt"),
      icon: "i-ph-copy",
      "data-dms-mockup-build-copy-prompt": "",
      onSelect: () => copy("build"),
    },
  ],
]);
const HEALTH_ICON = {
  error: "i-ph-x-circle",
  warning: "i-ph-warning",
  clean: "i-ph-check-circle",
} as const;
/** The worst severity among the findings: any error, else any warning, else none. */
const healthTone = computed<"error" | "warning" | undefined>(() => {
  const { findings } = health;
  if (findings.value.some((finding) => finding.severity === "error")) {
    return "error";
  }
  return findings.value.length ? "warning" : undefined;
});
/** The chip's own size, wide enough for a count of two digits at a legible type size; it sits on the button's corner, off its dots and its click point. */
const CHIP_UI = {
  base: "h-4 min-w-4 w-auto px-1 text-2xs font-semibold -translate-y-1/4 translate-x-1/4",
} as const;
const healthLabel = computed(() =>
  health.isOpen.value
    ? t("dms.mockup.health.hide")
    : t("dms.mockup.health.menu"),
);
const moreLabel = computed(() =>
  health.count.value > 0
    ? t("dms.mockup.more_health", { count: health.count.value })
    : t("dms.mockup.more"),
);
const exportLabel = computed(() => {
  const progress = pdf.progress.value;
  if (!pdf.isExporting.value) return t("dms.mockup.export_pdf");
  if (progress === undefined) return t("dms.mockup.export_pdf_running");
  if (progress.drawn < progress.total)
    return t("dms.mockup.export_pdf_progress", { ...progress });
  return t("dms.mockup.export_pdf_printing");
});
/** Whether no page is on screen to preview or size: the Overview, the DB explorer over it, or another mode than Pages. */
const isPageHidden = computed(
  () => isOverview.value || database.isOpen.value || mode.value !== "pages",
);
const isDiagramShown = computed(
  () => isOverview.value && !database.isOpen.value && mode.value === "pages",
);
const isExporting = computed(
  () => pdf.isExporting.value || customerExport.isExporting.value,
);
const viewItems = computed(() => [
  { label: t("dms.mockup.view_pages"), value: "pages" satisfies MockupView },
  {
    label: t("dms.mockup.view_database"),
    value: "database" satisfies MockupView,
    disabled: !database.isAvailable.value,
  },
  { label: t("dms.mockup.mode_design"), value: "design" satisfies MockupView },
]);
const view = computed<MockupView>({
  get: () => {
    if (mode.value !== "pages") return mode.value;
    return database.isOpen.value ? "database" : "pages";
  },
  set: (next) => {
    mode.value = next === "database" ? "pages" : next;
    if ((next === "database") !== database.isOpen.value) database.toggle();
  },
});

const menuItems = computed<DropdownMenuItem[][]>(() => {
  const groups: DropdownMenuItem[][] = [
    [
      {
        label: healthLabel.value,
        slot: "health",
        icon: HEALTH_ICON[healthTone.value ?? "clean"],
        "data-dms-mockup-health": "",
        disabled: mode.value === "build",
        onSelect: () => {
          health.isOpen.value = !health.isOpen.value;
        },
      },
      {
        label: history.isOpen.value
          ? t("dms.mockup.history_hide")
          : t("dms.mockup.history"),
        icon: "i-ph-clock-counter-clockwise",
        "data-dms-mockup-history": "",
        disabled: mode.value !== "pages",
        onSelect: () => history.toggle(),
      },
    ],
    [
      {
        label: exportLabel.value,
        icon: "i-ph-file-pdf",
        "data-dms-mockup-export-pdf": "",
        disabled: pdf.isExporting.value,
        onSelect: () => void pdf.run(),
      },
      {
        label: customerExport.isExporting.value
          ? t("dms.mockup.customer_export.running")
          : t("dms.mockup.customer_export.menu"),
        icon: "i-ph-file-html",
        "data-dms-mockup-customer-export": "",
        disabled: isReadOnly.value,
        onSelect: () => {
          customerExport.isOpen.value = true;
        },
      },
      {
        label: t("dms.mockup.customer_import.menu"),
        icon: "i-ph-chat-circle-dots",
        "data-dms-mockup-customer-import": "",
        disabled: isReadOnly.value,
        onSelect: () => {
          customerImport.isOpen.value = true;
        },
      },
      {
        label: t("dms.mockup.agent_open"),
        icon: "i-ph-terminal-window",
        "data-dms-mockup-own-agent-open": "",
        onSelect: () => {
          showsAgent.value = true;
        },
      },
      {
        label: t("dms.mockup.shortcuts_title"),
        icon: "i-ph-keyboard",
        kbds: keysOf("shortcuts"),
        "data-dms-mockup-shortcuts-open": "",
        onSelect: () => {
          showsShortcuts.value = true;
        },
      },
    ],
  ];
  const settings: DropdownMenuItem[] = [];
  if (!isPageHidden.value) {
    settings.push(
      ...MOCKUP_WIDTH_OPTIONS.map((option): DropdownMenuItem => ({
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
  if (settings.length > 0) groups.push(settings);
  return groups;
});

/** Where the back button leads, by what is on screen: a page open in the builder or the build page, the Design system canvas from its Focus view, or neither. */
type MockupBack = "diagram" | "design" | "build" | "mockups";

interface BackTarget {
  label: string;
  tip: string;
  shortcut?: MockupShortcutId;
  to?: string;
  leave?: () => void;
}

const backState = computed<MockupBack>(() => {
  if (mode.value === "design" && components.focusNode.value !== undefined) {
    return "design";
  }
  if (mode.value === "build") return "build";
  return isPageOpen.value ? "diagram" : "mockups";
});
const back = computed<BackTarget>(() => {
  const targets: Record<MockupBack, BackTarget> = {
    diagram: {
      label: t("dms.mockup.back_diagram"),
      tip: t("dms.mockup.close_page"),
      shortcut: "close_page",
      leave: closePage,
    },
    design: {
      label: t("dms.mockup.back_design"),
      tip: t("dms.mockup.design_system.focus_exit"),
      leave: () => {
        components.focusNode.value = undefined;
      },
    },
    build: {
      label: t("dms.mockup.back_diagram"),
      tip: t("dms.mockup.shortcut_close_build"),
      shortcut: "close_build",
      leave: () => {
        mode.value = "pages";
      },
    },
    mockups: {
      label: t("dms.mockup.back"),
      tip: t("dms.mockup.back_hint"),
      to: STUDIO_PATH,
    },
  };
  return targets[backState.value];
});

/** The Diagram tab picked while a page is open: the page closes, back to the diagram. */
function onReselect(value: string | number): void {
  if (value === "pages" && isPageOpen.value) closePage();
}
</script>

<template>
  <StudioHeader data-dms-mockup-topbar>
    <template #crumb>
      <MockupShortcutTip :label="back.tip" :shortcut="back.shortcut">
        <UButton
          :key="backState"
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-arrow-left"
          :to="back.to"
          :data-dms-mockup-back="backState"
          @click="back.leave?.()"
        >
          {{ back.label }}
        </UButton>
      </MockupShortcutTip>
      <span class="text-dimmed" aria-hidden="true">/</span>
      <MockupTitle
        :title="title"
        @rename="editing.edit({ kind: 'setTitle', title: $event })"
      />
      <UDashboardSearchButton
        :collapsed="!isWide"
        :label="t('dms.mockup.search.field')"
        :kbds="[searchHint]"
        :tooltip="{
          text: t('dms.mockup.search.button'),
          kbds: [searchHint],
          content: { side: 'bottom' },
        }"
        icon="i-ph-magnifying-glass-light"
        size="sm"
        :variant="isWide ? 'outline' : 'ghost'"
        :class="
          isWide
            ? 'border-default text-dimmed hover:border-accented hover:text-muted border-thin h-8 w-60 shrink-0 justify-start rounded-md bg-(--dms-bg-field) py-0 ps-2.5 pe-1.5 font-normal ring-0 hover:bg-(--dms-bg-field)'
            : undefined
        "
        :ui="SEARCH_UI"
        data-dms-mockup-search
      />
      <span
        v-if="!isConnected"
        class="text-muted text-xs"
        data-dms-mockup-disconnected
      >
        {{ t("dms.mockup.disconnected") }}
      </span>
    </template>
    <template #center>
      <div data-dms-mockup-view>
        <DmsSegmentedControl
          v-model="view"
          :items="viewItems"
          :aria-label="t('dms.mockup.view')"
          data-dms-mockup-mode-switch
          @reselect="onReselect"
        />
      </div>
    </template>
    <template #actions>
      <MockupBuildSummary
        v-if="isDiagramShown"
        :builds="syncBuild.builds.value"
      />
      <MockupBuiltSyncStatus
        v-if="!isPageHidden && syncBuild.open.value"
        :build="syncBuild.open.value.build"
        :is-syncing="syncBuild.open.value.isSyncing"
        :is-busy="
          syncBuild.syncing.value !== undefined &&
          !syncBuild.open.value.isSyncing
        "
        @sync="syncBuild.syncOpen"
      />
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
      <div v-if="mode !== 'build'" class="flex items-center">
        <MockupShortcutTip
          :label="
            t(isBuilding ? 'dms.mockup.run_hint' : 'dms.mockup.build_hint')
          "
        >
          <UButton
            size="sm"
            color="primary"
            icon="i-ph-hammer"
            class="rounded-e-none"
            data-dms-mockup-build
            @click="building.open()"
          >
            {{
              t(isBuilding ? "dms.mockup.build_running" : "dms.mockup.build")
            }}
          </UButton>
        </MockupShortcutTip>
        <MockupShortcutTip :label="t('dms.mockup.agent_copy_prompt')">
          <UDropdownMenu :items="buildMenuItems" :content="{ align: 'end' }">
            <UButton
              size="sm"
              color="primary"
              icon="i-ph-caret-down"
              class="border-inverted/30 border-s-thin rounded-s-none"
              :aria-label="t('dms.mockup.agent_copy_prompt')"
              data-dms-mockup-build-menu
            />
          </UDropdownMenu>
        </MockupShortcutTip>
      </div>
      <MockupShortcutTip :label="t('dms.mockup.more')">
        <UChip
          :show="health.count.value > 0"
          :text="health.count.value"
          :color="healthTone ?? 'warning'"
          size="md"
          :ui="CHIP_UI"
        >
          <UDropdownMenu :items="menuItems" :content="{ align: 'end' }">
            <template #health-label>
              <span class="flex items-center gap-2">
                {{ healthLabel }}
                <UBadge
                  v-if="health.count.value > 0"
                  :color="healthTone ?? 'warning'"
                  variant="solid"
                  size="sm"
                  class="rounded-pill"
                  data-dms-mockup-health-bubble
                  :data-dms-mockup-health-bubble-tone="healthTone ?? 'warning'"
                >
                  {{ health.count.value }}
                </UBadge>
              </span>
            </template>
            <UButton
              size="sm"
              color="neutral"
              :variant="
                health.isOpen.value || history.isOpen.value ? 'soft' : 'ghost'
              "
              :icon="isExporting ? 'i-ph-circle-notch' : 'i-ph-dots-three-bold'"
              :ui="
                isExporting
                  ? { leadingIcon: 'animate-spin motion-reduce:animate-none' }
                  : undefined
              "
              :aria-label="moreLabel"
              :aria-busy="isExporting || undefined"
              :data-dms-mockup-health-count="
                health.count.value > 0 ? health.count.value : undefined
              "
              :data-dms-mockup-health-tone="
                health.count.value > 0 ? (healthTone ?? 'warning') : undefined
              "
              data-dms-mockup-more
            />
          </UDropdownMenu>
        </UChip>
      </MockupShortcutTip>
    </template>
  </StudioHeader>
</template>
