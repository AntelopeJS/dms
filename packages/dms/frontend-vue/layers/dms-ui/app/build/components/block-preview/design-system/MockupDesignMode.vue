<script setup lang="ts">
import { computed, ref } from "vue";
import { useDesignSurface } from "../../../composables/block-preview/useDesignSurface";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import { logoChange } from "../../../utils/designLogoUploads";
import { dotGridStyle } from "../../../utils/dotGrid";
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
import MockupCanvasTools from "../MockupCanvasTools.vue";
import MockupDrawer from "../MockupDrawer.vue";
import DesignInspector from "./DesignInspector.vue";
import DesignSpecimenBoard from "./DesignSpecimenBoard.vue";

/**
 * The Design system mode: the project's design system as a specimen board
 * on the canvas, in the canvas's scheme, and its inspector on the right.
 * The board draws a change while it is made, then as written, and carries
 * every variable it reads, so it draws its scheme whatever the editor's.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();
const { t } = useI18n();
const { design, canvasScheme, health } = props.workbench;
const { snapshot, shown, status, problem } = design;

const designDocument = computed(() => snapshot.value?.document);
const { values: canvasValues } = useDesignSurface(props.workbench);
const logos = useProjectLogos(designDocument, design.logoUrl);
const isLogoLocked = computed(
  () => !design.isEditable.value || status.value === "writing",
);
const inspectorDrawer = useDrawerLayout(DRAWERS.designInspector);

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
      <main
        class="bg-muted absolute inset-0 overflow-auto bg-local px-10 pt-8 pb-24"
        :style="dotGridStyle()"
        data-dms-design-canvas
      >
        <div
          v-if="
            design.edits.value === 'draft' &&
            snapshot?.projectDirectory &&
            !isNoticeSeen
          "
          class="border-default bg-default mx-auto mb-4 flex max-w-272 items-center gap-3 rounded-lg border p-3"
          role="note"
          data-dms-design-draft-notice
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
        <DesignSpecimenBoard
          v-if="shown && canvasValues && snapshot"
          class="mx-auto max-w-272"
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
        <div
          v-else
          class="flex h-full flex-col items-center justify-center gap-2"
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
                ? t("dms.mockup.design_system.load_failed", {
                    error: problem ?? "",
                  })
                : t("dms.mockup.design_system.loading")
            }}
          </p>
        </div>
      </main>
      <MockupCanvasTools :workbench="workbench" />
    </div>
    <MockupDrawer
      side="right"
      :layout="inspectorDrawer"
      :label="t('dms.mockup.design_system.inspector')"
      :open-label="t('dms.mockup.design_system.inspector_open')"
      :resize-label="t('dms.mockup.panel_resize')"
    >
      <DesignInspector
        v-model:scheme="canvasScheme"
        :canvas-values="canvasValues"
        :design="design"
        :logos="logos"
        @start="workbench.designStart.open"
        @logo="workbench.designFromLogo"
      />
    </MockupDrawer>
  </div>
</template>
