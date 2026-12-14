<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { useDesignBoardFrame } from "../../../composables/block-preview/useDesignBoardFrame";
import { useDesignSurface } from "../../../composables/block-preview/useDesignSurface";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import { logoChange } from "../../../utils/designLogoUploads";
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
import MockupCanvas from "../MockupCanvas.vue";
import MockupCanvasTools from "../MockupCanvasTools.vue";
import MockupHistoryPanel from "../MockupHistoryPanel.vue";
import MockupRightDrawer from "../MockupRightDrawer.vue";
import MockupVersionBanner from "../MockupVersionBanner.vue";
import DesignInspector from "./DesignInspector.vue";
import DesignRestoreConfirm from "./DesignRestoreConfirm.vue";
import DesignSpecimenBoard from "./DesignSpecimenBoard.vue";

/**
 * The Design system mode: the project's design system as a specimen board,
 * one frame at its natural width on a pannable, zoomable canvas
 * (`MockupCanvas`), in the canvas's scheme, and its inspector on the right.
 * The canvas opens fitted to the board's width, and a "Go to" of the Health
 * panel moves its camera to the role card. The board draws a change while it
 * is made, then as written, and carries every variable it reads, so it draws
 * its scheme whatever the editor's. The loading state and the banner of a
 * version being previewed float over the canvas at their own size, whatever
 * the zoom. The inspector gives the right drawer to the
 * design system's history while it is open: a version previewed there is
 * drawn on the board read-only.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();
const { t, locale } = useI18n();
const K = "dms.mockup.design_system";
const {
  design,
  designVersions: versions,
  canvasScheme,
  health,
  designCanvas: canvas,
  viewerTool,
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
const inspectorDrawer = useDrawerLayout(DRAWERS.designInspector);
const right = computed(() =>
  versions.isOpen.value
    ? {
        label: `${K}.history_label`,
        open: `${K}.history_open`,
        icon: "i-ph-clock-counter-clockwise",
        short: "dms.mockup.history",
        close: "dms.mockup.history_hide",
      }
    : {
        label: `${K}.inspector`,
        open: `${K}.inspector_open`,
        icon: "i-ph-sliders-horizontal",
        short: "dms.mockup.inspector",
        close: `${K}.inspector_close`,
      },
);
const viewing = computed(() => {
  const version = versions.previewing.value;
  if (!version) return undefined;
  const day = versionDayTitle(version.at, locale.value, {
    today: t(`${K}.history_today`),
    yesterday: t(`${K}.history_yesterday`),
  });
  return t(`${K}.history_viewing`, { number: version.seq, day });
});
useDesignBoardFrame({
  canvas,
  frame: useTemplateRef<HTMLElement>("frame"),
  focus: health.focus,
});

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
    class="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_auto]"
    data-dms-design-mode
  >
    <div class="relative min-h-0 min-w-0">
      <MockupCanvas
        class="absolute inset-0"
        :camera="canvas"
        :tool="viewerTool"
        :label="t('dms.mockup.design_system.board_canvas_label')"
        :is-open="canvas.isOpen.value"
        data-dms-design-canvas
      >
        <div
          v-if="shown && canvasValues && snapshot"
          ref="frame"
          class="absolute top-0 left-0 w-272"
          data-dms-design-frame
        >
          <DesignSpecimenBoard
            :values="shown"
            :drawn="canvasValues"
            :scheme="canvasScheme"
            :name="
              brandName(designDocument) ?? t('dms.mockup.design_system.name')
            "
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
          />
        </div>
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
          <div
            v-if="!(shown && canvasValues && snapshot)"
            class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2"
            role="status"
            data-dms-design-empty
          >
            <UIcon
              :name="
                status === 'failed'
                  ? 'i-ph-warning-circle'
                  : 'i-ph-circle-notch'
              "
              class="text-muted size-6"
              :class="{
                'animate-spin motion-reduce:animate-none': status !== 'failed',
              }"
            />
            <p class="text-muted text-sm">
              {{
                status === "failed"
                  ? t("dms.mockup.design_system.load_failed", {
                      error: problem ?? "",
                    })
                  : t("dms.mockup.design_system.loading")
              }}
            </p>
          </div>
        </template>
      </MockupCanvas>
      <MockupCanvasTools :workbench="workbench" view="design" />
    </div>
    <MockupRightDrawer
      :health="health"
      :layout="inspectorDrawer"
      :label="t(right.label)"
      :open-label="t(right.open)"
      :close-label="t(right.close)"
      :icon="right.icon"
      :short-label="t(right.short)"
    >
      <MockupHistoryPanel
        v-if="versions.isOpen.value"
        :title="t(`${K}.history_title`, { name: versions.system.value?.name })"
        :versions="versions.versions.value"
        :previewing="versions.previewing.value?.seq"
        :is-loading="versions.isLoading.value"
        :has-failed="versions.hasFailed.value"
        :can-delete="false"
        @preview="versions.preview"
        @restore="versions.restore"
        @close="versions.close"
      />
      <DesignInspector
        v-else
        v-model:scheme="canvasScheme"
        :canvas-values="canvasValues"
        :design="design"
        :systems="workbench.designSystems"
        :logos="logos"
        @start="workbench.designStart.open"
        @logo="workbench.designFromLogo"
        @history="versions.toggle"
      />
    </MockupRightDrawer>
    <DesignRestoreConfirm :versions="versions" />
  </div>
</template>
