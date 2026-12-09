<script setup lang="ts">
import { computed, ref, useTemplateRef } from "vue";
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
import { useProjectLogos } from "../../../composables/block-preview/useProjectLogos";
import {
  DRAWERS,
  useDrawerLayout,
} from "../../../composables/block-preview/useDrawerLayout";
import MockupCanvas from "../MockupCanvas.vue";
import MockupCanvasTools from "../MockupCanvasTools.vue";
import MockupRightDrawer from "../MockupRightDrawer.vue";
import DesignInspector from "./DesignInspector.vue";
import DesignSpecimenBoard from "./DesignSpecimenBoard.vue";

/**
 * The Design system mode: the project's design system as a specimen board,
 * one frame at its natural width on a pannable, zoomable canvas
 * (`MockupCanvas`), in the canvas's scheme, and its inspector on the right.
 * The canvas opens fitted to the board's width, and a "Go to" of the Health
 * panel moves its camera to the role card. The board draws a change while it
 * is made, then as written, and carries every variable it reads, so it draws
 * its scheme whatever the editor's. The drafts notice and the loading state
 * float over the canvas at their own size, whatever the zoom.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();
const { t } = useI18n();
const {
  design,
  canvasScheme,
  health,
  designCanvas: canvas,
  viewerTool,
} = props.workbench;
const { snapshot, shown, status, problem } = design;

const designDocument = computed(() => snapshot.value?.document);
const { values: canvasValues } = useDesignSurface(props.workbench);
const logos = useProjectLogos(designDocument, design.logoUrl);
const isLogoLocked = computed(
  () => !design.isEditable.value || status.value === "writing",
);
const inspectorDrawer = useDrawerLayout(DRAWERS.designInspector);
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

/** The key this viewer's choice to close the drafts notice is kept under, one per project. */
const noticeKey = computed(
  () =>
    `dms.mockup.design-draft-notice:${snapshot.value?.projectDirectory ?? ""}`,
);
const closedFor = ref<string>();

/** Whether this viewer closed the notice that design changes stay in drafts, for this project; storage may be blocked, which shows it again. */
const isNoticeSeen = computed(() => {
  if (closedFor.value === noticeKey.value) return true;
  try {
    return globalThis.localStorage.getItem(noticeKey.value) === "seen";
  } catch {
    return false;
  }
});

function closeNotice(): void {
  closedFor.value = noticeKey.value;
  try {
    globalThis.localStorage.setItem(noticeKey.value, "seen");
  } catch {
    return;
  }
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
            :roles="snapshot.colors"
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
            v-if="
              design.edits.value === 'draft' &&
              snapshot?.projectDirectory &&
              !isNoticeSeen
            "
            class="border-default bg-default absolute inset-x-4 top-4 z-30 mx-auto flex max-w-272 items-center gap-3 rounded-lg border p-3"
            role="note"
            data-dms-design-draft-notice
            data-dms-canvas-cover
          >
            <UIcon name="i-ph-note-pencil" class="text-muted size-4 shrink-0" />
            <p class="text-default flex-1 text-sm">
              {{ t("dms.mockup.design_system.draft_notice") }}
            </p>
            <UButton
              size="xs"
              color="neutral"
              variant="outline"
              class="rounded-md"
              :label="t('dms.mockup.design_system.draft_notice_close')"
              data-dms-design-draft-notice-close
              @click="closeNotice"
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
      :label="t('dms.mockup.design_system.inspector')"
      :open-label="t('dms.mockup.design_system.inspector_open')"
      icon="i-ph-sliders-horizontal"
      :short-label="t('dms.mockup.inspector')"
    >
      <DesignInspector
        v-model:scheme="canvasScheme"
        :canvas-values="canvasValues"
        :design="design"
        :logos="logos"
        @start="workbench.designStart.open"
        @logo="workbench.designFromLogo"
      />
    </MockupRightDrawer>
  </div>
</template>
