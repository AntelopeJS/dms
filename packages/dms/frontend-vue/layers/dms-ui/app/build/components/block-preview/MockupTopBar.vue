<script setup lang="ts">
import { computed } from "vue";
import type { DropdownMenuItem } from "@nuxt/ui";
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import { MOCKUP_WIDTH_OPTIONS, type MockupWidth } from "../../utils/mockup";
import { MOCKUP_MODES, type MockupMode } from "../../utils/mockupModes";
import { useMockupShortcutKeys } from "../../composables/block-preview/useMockupShortcutKeys";
import MockupProblemsHeading from "./MockupProblemsHeading.vue";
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
  isPreviewing,
  title,
  health,
  issues,
  isConnected,
  isOverview,
  problems,
  focusProblem,
  history,
  editing,
  database,
  pdf,
  runs,
  build,
  agent,
  copy,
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
/** The dot on the `⋯` button: red while the spec has errors, amber with warnings only, none when it is clean. */
const problemDot = computed<"error" | "warning" | undefined>(() => {
  if (problems.value.some((problem) => problem.severity === "error")) {
    return "error";
  }
  return problems.value.length ? "warning" : undefined;
});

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

/** A problem row wraps its message and its location, which a long one would stretch the menu for. */
const PROBLEM_ROW_UI = {
  itemLabel: "whitespace-normal line-clamp-2",
  itemDescription: "whitespace-normal line-clamp-2",
} as const;

/** The group's heading in the menu's own type, 11px sans-serif as written, not the uppercase mono of an eyebrow. */
const PROBLEMS_HEADING_UI = {
  label:
    "gap-0 px-2 pt-1.5 pb-0.5 font-sans text-2xs font-normal tracking-normal normal-case text-muted",
} as const;

function problemsGroup(): DropdownMenuItem[] {
  const errors = problems.value.filter((p) => p.severity === "error").length;
  const warnings = problems.value.length - errors;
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
    ...problems.value.map((problem): DropdownMenuItem => ({
      label: problem.message,
      description: [problem.where, problem.fix].filter(Boolean).join(" · "),
      slot: "problem",
      ui: PROBLEM_ROW_UI,
      severity: problem.severity,
      "data-dms-mockup-problem": problem.severity,
      onSelect: () => focusProblem(problem.target),
    })),
  ];
}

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
    label: t("dms.mockup.design_edits_direct"),
    icon: "i-ph-lightning",
    checked: design.edits.value === "direct",
    disabled: mode.value === "pages" || design.edits.value === undefined,
    "data-dms-mockup-design-edits": "",
    onUpdateChecked: (checked: boolean) => void setEdits(checked),
  });
  const groups: DropdownMenuItem[][] = problems.value.length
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
      onSelect: () => {
        showsShortcuts.value = true;
      },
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
      <MockupShortcutTip :label="t('dms.mockup.agent_open_hint')">
        <UButton
          size="sm"
          color="neutral"
          :variant="agent.isOpen.value ? 'soft' : 'ghost'"
          icon="i-ph-terminal-window"
          :aria-pressed="agent.isOpen.value"
          data-dms-mockup-own-agent-toggle
          @click="agent.toggle()"
        >
          {{ t("dms.mockup.agent_open") }}
        </UButton>
      </MockupShortcutTip>
      <div class="flex items-center">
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
            @click="build()"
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
              class="border-inverted/30 rounded-s-none border-s"
              :aria-label="t('dms.mockup.agent_copy_prompt')"
              data-dms-mockup-build-menu
            />
          </UDropdownMenu>
        </MockupShortcutTip>
      </div>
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
              :variant="history.isOpen.value ? 'soft' : 'ghost'"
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
