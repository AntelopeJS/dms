<script setup lang="ts">
import { computed, provide, ref, shallowRef, useTemplateRef } from "vue";
import type { JsonValue } from "../../../../../../../dms-core/app/types/json";
import { COMPONENTS_PROJECT } from "../../../../composables/block-preview/componentsProject";
import type { ReachTest } from "../../../../composables/block-preview/componentsReach";
import { useCodeUsages } from "../../../../composables/block-preview/useCodeUsages";
import { useComponentsDesign } from "../../../../composables/block-preview/useComponentsDesign";
import { useDesignSurface } from "../../../../composables/block-preview/useDesignSurface";
import { useForcedStates } from "../../../../composables/block-preview/useForcedStates";
import { useMockupGoTo } from "../../../../composables/block-preview/useMockupGoTo";
import type { MockupWorkbench } from "../../../../composables/block-preview/useMockupWorkbench";
import {
  cardUsages,
  compositionChain,
  type ComponentCard,
} from "../../../../utils/designComposition";
import {
  type AtomUsage,
  type AgentRequest,
  mockupAtomUsages,
  mockupSketches,
  requestNote,
} from "../../../../utils/mockupAtomUsage";
import MockupCanvasTools from "../../MockupCanvasTools.vue";
import ComponentsCanvas from "./ComponentsCanvas.vue";
import ComponentsInspector from "./ComponentsInspector.vue";

/**
 * The Components mode: a canvas of cards by level, linked by composition,
 * and the inspector at the right, where the Design system mode has its own.
 * Atoms are tuned in the inspector and every card made of them follows. The
 * chain of the card hovered, on the canvas or in the inspector, else of the
 * one selected, lights up both ways; while a choice of "Apply to" is
 * hovered, what it would change is tinted instead, and the inspector offers
 * to fit what is off screen. Usages come from the mockup's spec and from the
 * project's own Vue code, which the dev server counts again after each hot
 * update and each time the window takes the focus back. A request to the
 * agent is pinned as a note on the first place of the mockup it is about,
 * else on the first page.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();
const { components: canvas, design, spec, mode, session } = props.workbench;
const tuning = useComponentsDesign(design);
useDesignSurface(props.workbench);
useForcedStates();

const hovered = ref<string>();
const linkHovered = ref<string>();
const reach = shallowRef<ReachTest>();
const offscreen = ref(0);
const canvasView =
  useTemplateRef<InstanceType<typeof ComponentsCanvas>>("canvasView");
const codeUsages = useCodeUsages(
  (url) => props.workbench.$authFetch<JsonValue>(url),
  computed(() => mode.value === "components"),
);
const usages = computed((): readonly AtomUsage[] => [
  ...(spec.value ? mockupAtomUsages(spec.value) : []),
  ...codeUsages.value,
]);
const goTo = useMockupGoTo({
  mode,
  openPage: (id) => props.workbench.openPage(id),
  pageIndex: props.workbench.pageIndex,
  spec,
  selection: props.workbench.editing.selection,
});
provide(COMPONENTS_PROJECT, {
  sketches: computed(() => (spec.value ? mockupSketches(spec.value) : [])),
  goTo,
});
const toast = useToast();
const { t } = useI18n();
const focused = computed(
  () => linkHovered.value ?? hovered.value ?? canvas.selected.value?.card,
);
const chain = computed(() =>
  focused.value ? compositionChain(focused.value) : undefined,
);

function pagesOf(card: ComponentCard): number {
  return new Set(
    cardUsages(card, usages.value).flatMap((usage) =>
      usage.kind === "mockup" ? [usage.page] : [],
    ),
  ).size;
}

async function ask(request: AgentRequest): Promise<void> {
  const note = spec.value && requestNote(request, spec.value);
  if (!note) return;
  await session.addAnnotation(note.draft);
  if (session.hasRequestFailed.value) return;
  toast.add({
    title: t("dms.mockup.design_system.tuner.noted", { page: note.pageTitle }),
    icon: "i-ph-push-pin",
  });
}
</script>

<template>
  <div
    class="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_20rem]"
    data-dms-components-mode
  >
    <div class="relative min-h-0 min-w-0">
      <ComponentsCanvas
        ref="canvasView"
        v-model:hovered="hovered"
        v-model:offscreen="offscreen"
        :canvas="canvas"
        :chain="chain"
        :focused="focused"
        :pages-of="pagesOf"
        :reach="reach"
      />
      <MockupCanvasTools :workbench="workbench" />
    </div>
    <ComponentsInspector
      :design="design"
      :tuning="tuning"
      :selected="canvas.selected.value"
      :usages="usages"
      :offscreen="reach ? offscreen : 0"
      @select="canvas.select($event)"
      @preview="reach = $event"
      @fit-reach="canvasView?.fitReach()"
      @hover="linkHovered = $event"
      @go-to="goTo($event)"
      @ask="ask($event)"
    />
  </div>
</template>
