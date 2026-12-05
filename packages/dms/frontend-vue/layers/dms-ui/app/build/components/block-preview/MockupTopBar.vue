<script setup lang="ts">
import { computed } from "vue";
import type { DropdownMenuItem } from "@nuxt/ui";
import type { MockupPanelSide } from "../../composables/block-preview/useMockupPanels";
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import type { MockupShortcutId } from "../../utils/mockupShortcuts";
import { MOCKUP_WIDTH_OPTIONS, type MockupWidth } from "../../utils/mockup";
import { MOCKUP_MODES, type MockupMode } from "../../utils/mockupModes";
import { useMockupShortcutKeys } from "../../composables/block-preview/useMockupShortcutKeys";
import MockupShortcutTip from "./MockupShortcutTip.vue";
import MockupTitle from "./MockupTitle.vue";

const MOCKUPS_PATH = "/mockups";

const WIDTH_ICONS: Record<MockupWidth, string> = {
  desktop: "i-ph-desktop",
  mobile: "i-ph-device-mobile",
};

/** What the switch in the middle shows: a mode of the editor, or the DB explorer over the Pages canvas. */
type MockupView = "pages" | "database" | MockupMode;

const props = defineProps<{ workbench: MockupWorkbench }>();

const { t } = useI18n();
const { keysOf } = useMockupShortcutKeys();
const {
  mode,
  width,
  realData,
  hasRealData,
  isPreviewing,
  title,
  health,
  issues,
  isConnected,
  isOverview,
  panels,
  history,
  editing,
  database,
  pdf,
  runs,
  build,
  showsShortcuts,
} = props.workbench;
const { design } = props.workbench;
const { presentError } = useApiErrorPresenter();

/** Switches where the editor writes the design system; a refusal, while drafts are pending, says which draft to apply or discard. */
async function setEdits(isDirect: boolean): Promise<void> {
  await design.setEdits(isDirect ? "direct" : "draft");
  const refusal = design.editsRefusal.value;
  if (!refusal) return;
  presentError(refusal, {
    fallbackKey: design.draftState.value
      ? "dms.mockup.design_edits_refused_own"
      : "dms.mockup.design_edits_refused_other",
    params: { title: title.value },
  });
}
const isBuilding = computed(() => runs.isRunning("build"));
const HEALTH_LOOK = {
  error: { color: "error", icon: "i-ph-x-circle" },
  warning: { color: "warning", icon: "i-ph-warning" },
  success: { color: "success", icon: "i-ph-check-circle" },
} as const;
/** Issues are errors, which the compiler cannot build; any other finding is not clean yet either, so Health is not green. */
const healthLook = computed(() => {
  if (issues.value.length) return HEALTH_LOOK.error;
  return health.count.value ? HEALTH_LOOK.warning : HEALTH_LOOK.success;
});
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

const viewItems = computed(() => [
  { label: t("dms.mockup.view_pages"), value: "pages" satisfies MockupView },
  {
    label: t("dms.mockup.view_database"),
    value: "database" satisfies MockupView,
    disabled: !database.isAvailable.value,
  },
  ...MOCKUP_MODES.filter((value) => value !== "pages").map((value) => ({
    label: t(`dms.mockup.mode_${value}`),
    value: value satisfies MockupView,
  })),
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
  const session: DropdownMenuItem[] = [
    {
      label: t("dms.mockup.history"),
      icon: "i-ph-clock-counter-clockwise",
      "data-dms-mockup-history": "",
      disabled: mode.value !== "pages",
      onSelect: () => history.toggle(),
    },
  ];
  session.push({
    type: "checkbox",
    label: t("dms.mockup.real_data"),
    icon: "i-ph-database",
    checked: hasRealData.value && realData.value,
    disabled: !hasRealData.value,
    onUpdateChecked: (checked: boolean) => {
      realData.value = checked;
    },
  });
  session.push({
    type: "checkbox",
    label: t("dms.mockup.design_edits_direct"),
    icon: "i-ph-lightning",
    checked: design.edits.value === "direct",
    disabled: mode.value === "pages" || design.edits.value === undefined,
    "data-dms-mockup-design-edits": "",
    onUpdateChecked: (checked: boolean) => void setEdits(checked),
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
        onSelect: () => {
          showsShortcuts.value = true;
        },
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
    checked: panels.open.value[side] && !isPageHidden.value,
    disabled: isPageHidden.value,
    onUpdateChecked: () => panels.toggle(side),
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
      <MockupTitle
        :title="title"
        @rename="editing.edit({ kind: 'setTitle', title: $event })"
      />
      <MockupShortcutTip :label="t('dms.mockup.health.hint')">
        <UButton
          size="sm"
          :color="healthLook.color"
          variant="subtle"
          class="shrink-0"
          :icon="healthLook.icon"
          :aria-pressed="health.isOpen.value"
          data-dms-mockup-health
          @click="health.isOpen.value = !health.isOpen.value"
        >
          {{ t("dms.mockup.health.count", { count: health.count.value }) }}
        </UButton>
      </MockupShortcutTip>
      <span
        v-if="!isConnected"
        class="text-muted text-xs"
        data-dms-mockup-disconnected
      >
        {{ t("dms.mockup.disconnected") }}
      </span>
    </div>
    <div data-dms-mockup-view>
      <DmsSegmentedControl
        v-model="view"
        :items="viewItems"
        :aria-label="t('dms.mockup.view')"
        data-dms-mockup-mode-switch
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
          :loading="pdf.isExporting.value"
          data-dms-mockup-export-pdf
          @click="pdf.run()"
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
          @click="build()"
        >
          {{ t(isBuilding ? "dms.mockup.build_running" : "dms.mockup.build") }}
        </UButton>
      </MockupShortcutTip>
      <MockupShortcutTip :label="t('dms.mockup.more')">
        <UDropdownMenu :items="menuItems" :content="{ align: 'end' }">
          <UButton
            size="sm"
            color="neutral"
            :variant="history.isOpen.value ? 'soft' : 'ghost'"
            icon="i-ph-dots-three-bold"
            :aria-label="t('dms.mockup.more')"
            data-dms-mockup-more
          />
        </UDropdownMenu>
      </MockupShortcutTip>
    </div>
  </header>
</template>
