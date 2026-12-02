<script setup lang="ts">
import { computed } from "vue";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import { dotGridStyle } from "../../../utils/dotGrid";
import {
  brandName,
  densityChoice,
  ownLogo,
  radiusChoice,
} from "../../../utils/designSystemView";
import MockupCanvasTools from "../MockupCanvasTools.vue";
import DesignInspector from "./DesignInspector.vue";
import DesignSpecimenBoard from "./DesignSpecimenBoard.vue";

/**
 * The Design system mode: the project's design system as a specimen board
 * on the canvas, in the canvas's scheme, and its inspector on the right.
 * The board draws a change while it is made, then as written.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();
const { t } = useI18n();
const appConfig = useDmsAppConfig();
const { design, canvasScheme } = props.workbench;
const { snapshot, shown, status, problem } = design;

const document = computed(() => snapshot.value?.document);
/** The project's logo as the dashboard serves it, the dark one falling back to light; none while the DMS logo stands in. */
const logos = computed(() => {
  const logo = appConfig.branding?.logo?.default;
  if (!logo || ownLogo(document.value, "light") === undefined) return {};
  return { light: logo.light, dark: logo.dark ?? logo.light };
});
</script>

<template>
  <div
    class="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_20rem]"
    data-dms-design-mode
  >
    <div class="relative min-h-0 min-w-0">
      <main
        class="bg-muted absolute inset-0 overflow-auto bg-local px-10 pt-8 pb-24"
        :style="dotGridStyle()"
        data-dms-design-canvas
      >
        <DesignSpecimenBoard
          v-if="shown && snapshot"
          class="mx-auto max-w-[68rem]"
          :values="shown"
          :scheme="canvasScheme"
          :name="brandName(document) ?? t('dms.mockup.design_system.name')"
          :vision="document?.vision"
          :logo="logos[canvasScheme]"
          :roles="snapshot.colors"
          :radius="radiusChoice(document)"
          :density="densityChoice(document)"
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
    <DesignInspector
      v-model:scheme="canvasScheme"
      :design="design"
      :logos="logos"
    />
  </div>
</template>
