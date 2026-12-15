<script setup lang="ts">
import { computed, nextTick, provide, ref, useTemplateRef, watch } from "vue";
import { DESIGN_BOARD_SELECTED } from "../../../composables/block-preview/useDesignBoardFrame";
import { useDesignSurface } from "../../../composables/block-preview/useDesignSurface";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import { logoChange } from "../../../utils/designLogoUploads";
import type { DesignSection } from "../../../utils/designSections";
import type { DesignLogoSlot } from "../../../utils/designSystemEdits";
import type { DesignScheme } from "../../../utils/designSystem";
import {
  brandName,
  densityChoice,
  radiusChoice,
} from "../../../utils/designSystemView";
import { versionDayTitle } from "../../../utils/mockupVersionDays";
import { useProjectLogos } from "../../../composables/block-preview/useProjectLogos";
import {
  DRAWERS,
  useDrawerLayout,
} from "../../../composables/block-preview/useDrawerLayout";
import MockupDrawer from "../MockupDrawer.vue";
import MockupVersionBanner from "../MockupVersionBanner.vue";
import ComponentsArea from "./components/ComponentsArea.vue";
import DesignInspector from "./DesignInspector.vue";
import DesignRestoreConfirm from "./DesignRestoreConfirm.vue";
import DesignSpecimenBoard from "./DesignSpecimenBoard.vue";

/**
 * The Design system tab: the project's design system and its components on
 * one canvas, with the design system's settings in a panel at the left, its
 * rail reading "Design system" and the system's name, and the components
 * area, with its own inspector or the system's history at the right, beside
 * it. The canvas reads from left to right: the design system's board, drawn
 * at its natural width in the canvas's scheme (a change shows on it while it
 * is made, then as written, and the board carries every variable it reads, so
 * it draws its scheme whatever the editor's), then the atoms, the molecules
 * and the organisms. While the design system is not loaded, or failed to
 * load, the status takes the board's place in the canvas. A version being
 * previewed from the history has its banner float over the canvas at its own
 * size, whatever the zoom, and is drawn on the board read-only. A click on a
 * region of the board opens the settings, unfolded when they were folded, at
 * the section the region belongs to, and the board stays outlined until they
 * fold or a card of the canvas is selected.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();
const { t, locale } = useI18n();
const K = "dms.mockup.design_system";
const {
  design,
  designSystems,
  designVersions: versions,
  canvasScheme,
  health,
} = props.workbench;
const {
  snapshot,
  shown,
  status,
  problem,
  shownDocument: designDocument,
} = design;
const { values: canvasValues } = useDesignSurface(props.workbench);
const logos = useProjectLogos(designDocument, design.logoUrl);
const isLogoLocked = computed(
  () => !design.isEditable.value || status.value === "writing",
);
const settingsDrawer = useDrawerLayout(DRAWERS.designInspector);
const inspector =
  useTemplateRef<InstanceType<typeof DesignInspector>>("inspector");
const isBoardSelected = ref(false);
provide(DESIGN_BOARD_SELECTED, isBoardSelected);
watch(settingsDrawer.collapsed, (isFolded) => {
  if (isFolded) isBoardSelected.value = false;
});
watch(props.workbench.components.selected, (selected) => {
  if (selected) isBoardSelected.value = false;
});
const name = computed(
  () =>
    designSystems.current.value?.name ??
    brandName(designDocument.value) ??
    t(`${K}.name`),
);
const rail = computed(() => t(`${K}.rail`, { name: name.value }));
const viewing = computed(() => {
  const version = versions.previewing.value;
  if (!version) return undefined;
  const day = versionDayTitle(version.at, locale.value, {
    today: t(`${K}.history_today`),
    yesterday: t(`${K}.history_yesterday`),
  });
  return t(`${K}.history_viewing`, { number: version.seq, day });
});

async function openSettings(section: DesignSection | undefined): Promise<void> {
  isBoardSelected.value = true;
  settingsDrawer.collapsed.value = false;
  await nextTick();
  await inspector.value?.reveal(section);
}

async function setLogo(
  slot: DesignLogoSlot,
  mode: DesignScheme,
  file: File | null,
): Promise<void> {
  await design.apply(await logoChange(slot, mode, file));
}
</script>

<template>
  <div
    class="grid min-h-0 flex-1 grid-cols-[auto_minmax(0,1fr)]"
    data-dms-design-mode
  >
    <MockupDrawer
      side="left"
      :layout="settingsDrawer"
      :label="rail"
      :open-label="t(`${K}.inspector_open`)"
      :close-label="t(`${K}.inspector_close`)"
      icon="i-ph-palette"
      :short-label="rail"
      :resize-label="t('dms.mockup.panel_resize')"
    >
      <DesignInspector
        ref="inspector"
        v-model:scheme="canvasScheme"
        :canvas-values="canvasValues"
        :design="design"
        :systems="designSystems"
        :logos="logos"
        :is-history-open="versions.isOpen.value"
        @start="workbench.designStart.open"
        @logo="workbench.designFromLogo"
        @history="versions.toggle"
      />
    </MockupDrawer>
    <ComponentsArea :workbench="workbench">
      <template v-if="shown && canvasValues && snapshot" #board>
        <DesignSpecimenBoard
          :values="shown"
          :drawn="canvasValues"
          :scheme="canvasScheme"
          :name="name"
          :vision="designDocument?.vision"
          :logos="logos"
          :is-logo-locked="isLogoLocked"
          :roles="design.shownColors.value"
          :radius="radiusChoice(designDocument)"
          :density="densityChoice(designDocument)"
          :findings="health.findings.value"
          :focus="health.focus.value"
          @health="health.isOpen.value = true"
          @logo="setLogo"
          @section="openSettings"
        />
      </template>
      <template v-else #status>
        <div
          class="pointer-events-none flex flex-col items-center justify-center gap-2 py-24"
          role="status"
          data-dms-design-empty
        >
          <UIcon
            :name="
              status === 'failed' ? 'i-ph-warning-circle' : 'i-ph-circle-notch'
            "
            class="text-muted size-6"
            :class="{
              'animate-spin motion-reduce:animate-none': status !== 'failed',
            }"
          />
          <p class="text-muted text-sm">
            {{
              status === "failed"
                ? t(`${K}.load_failed`, { error: problem ?? "" })
                : t(`${K}.loading`)
            }}
          </p>
        </div>
      </template>
      <template #screen>
        <div
          v-if="versions.previewing.value"
          class="bg-default absolute inset-x-0 top-0 z-30"
          data-dms-canvas-cover
        >
          <MockupVersionBanner
            :seq="versions.previewing.value.seq"
            :label="viewing"
            :back-label="t(`${K}.history_leave`)"
            :has-newer="false"
            :is-restoring="versions.isRestoring.value"
            @restore="versions.restore(versions.previewing.value.seq)"
            @back="versions.backToCurrent"
          />
        </div>
      </template>
    </ComponentsArea>
    <DesignRestoreConfirm :versions="versions" />
  </div>
</template>
