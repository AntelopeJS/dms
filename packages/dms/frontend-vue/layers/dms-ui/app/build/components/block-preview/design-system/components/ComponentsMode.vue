<script setup lang="ts">
import {
  computed,
  nextTick,
  provide,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import type { JsonValue } from "../../../../../../../dms-core/app/types/json";
import { COMPONENTS_PROJECT } from "../../../../composables/block-preview/componentsProject";
import { detach } from "../../../../composables/detach";
import type { ReachTest } from "../../../../composables/block-preview/componentsReach";
import { useCodeUsages } from "../../../../composables/block-preview/useCodeUsages";
import { useComponentsDesign } from "../../../../composables/block-preview/useComponentsDesign";
import { useDesignSurface } from "../../../../composables/block-preview/useDesignSurface";
import {
  DRAWERS,
  useDrawerLayout,
} from "../../../../composables/block-preview/useDrawerLayout";
import { useForcedStates } from "../../../../composables/block-preview/useForcedStates";
import {
  COMPOSITIONS_CARD,
  selectionCard,
  selectionOfCard,
  type ComponentsSelection,
} from "../../../../composables/block-preview/useComponentsCanvas";
import { useMockupGoTo } from "../../../../composables/block-preview/useMockupGoTo";
import type { MockupWorkbench } from "../../../../composables/block-preview/useMockupWorkbench";
import { useProjectCompositions } from "../../../../composables/block-preview/useProjectCompositions";
import { useQuickJumpKey } from "../../../../composables/block-preview/useQuickJumpKey";
import {
  componentsGraph,
  GRAPH_KIND_ICON,
} from "../../../../utils/componentsGraph";
import { outlineComposition } from "../../../../utils/componentsOutline";
import { atomKey } from "../../../../utils/designComponents";
import {
  type ProjectComposition,
  usedElsewhere,
} from "../../../../utils/projectCompositions";
import {
  cardUsages,
  compositionOfCard,
  type ComponentCard,
} from "../../../../utils/designComposition";
import { useCardTitle } from "../../../../composables/block-preview/useCardTitle";
import {
  type AtomUsage,
  type AgentRequest,
  compositionPlaces,
  mockupAtomUsages,
  mockupSketches,
  requestNote,
  withConvertedSketches,
} from "../../../../utils/mockupAtomUsage";
import {
  layoutPathOf,
  type MockupSpecNode,
} from "../../../../utils/mockupSpec";
import MockupCanvasTools from "../../MockupCanvasTools.vue";
import MockupConvertModal from "../../MockupConvertModal.vue";
import MockupRightDrawer from "../../MockupRightDrawer.vue";
import MockupSelectionPill from "../../MockupSelectionPill.vue";
import ComponentsCanvas from "./ComponentsCanvas.vue";
import ComponentsFocusView from "./ComponentsFocusView.vue";
import ComponentsInspector from "./ComponentsInspector.vue";
import ComponentsOutline from "./ComponentsOutline.vue";
import ComponentsQuickJump from "./ComponentsQuickJump.vue";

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
 * else on the first page. The project's named compositions are read again
 * each time the mode opens and the window takes the focus back. Focus shows
 * over the canvas, on the node the URL keeps: the card or composition in
 * focus is the one selected, so the inspector follows it, and a card the
 * inspector, the outline or the quick jump selects is taken into focus.
 * Each time the mode shows, the keyboard goes to Focus when it is open, else
 * to the canvas. A sketch converts into a reusable component from here as in
 * Pages; a sketch converted shows at once as a composition to compose, which
 * the agent is asked to compose only on the person's request.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();
const {
  components: canvas,
  design,
  spec,
  mode,
  session,
  health,
  viewerTool,
} = props.workbench;
const samples = props.workbench.componentSamples;
const tuning = useComponentsDesign(design);
useDesignSurface(props.workbench);
useForcedStates();

const hovered = ref<string>();
const linkHovered = ref<string>();
const reach = shallowRef<ReachTest>();
const offscreen = ref(0);
const canvasView =
  useTemplateRef<InstanceType<typeof ComponentsCanvas>>("canvasView");
const focusView =
  useTemplateRef<InstanceType<typeof ComponentsFocusView>>("focusView");
const isOpen = computed(() => mode.value === "components");
const get = (url: string) => props.workbench.$authFetch<JsonValue>(url);
const codeUsages = useCodeUsages(get, isOpen);
const listed = useProjectCompositions(get, isOpen);
const compositions = {
  list: computed(() =>
    spec.value
      ? withConvertedSketches(listed.list.value, spec.value)
      : listed.list.value,
  ),
  read: listed.read,
};
const converting = ref<string>();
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
const placesOf = (name: string) =>
  spec.value ? compositionPlaces(spec.value, name) : [];
const elsewhereOf = (name: string) => {
  const composition = compositions.list.value.find(
    (entry) => entry.name === name,
  );
  return composition ? usedElsewhere(composition, props.workbench.name) : [];
};
const toast = useToast();
const { t } = useI18n();
const titleOf = useCardTitle();
const usedOf = (composition: ProjectComposition): number =>
  placesOf(composition.name).length +
  elsewhereOf(composition.name).reduce((sum, entry) => sum + entry.places, 0);
const isJumping = ref(false);
const inspectorDrawer = useDrawerLayout(DRAWERS.componentsInspector);
const outlineCompositions = computed(() =>
  compositions.list.value.map((entry) => outlineComposition(entry, usedOf)),
);
const jumpItems = computed(() => [
  ...canvas.cards.value.list.flatMap((card) =>
    card.lane === "project"
      ? []
      : [{ id: card.id, label: titleOf(card), kind: card.lane }],
  ),
  ...outlineCompositions.value.map((entry) => ({
    ...entry,
    kind: "composition",
  })),
]);
const selectedCard = computed(() =>
  canvas.selected.value ? selectionCard(canvas.selected.value) : undefined,
);
useQuickJumpKey(isOpen, () => {
  isJumping.value = true;
});

async function giveKeyboard(byPointer = false): Promise<void> {
  await nextTick();
  (focusNode.value ? focusView.value : canvasView.value)?.focus(byPointer);
}

watch(
  isOpen,
  (isShown) => {
    if (isShown) detach(giveKeyboard(true));
  },
  { immediate: true },
);

/** Selects the card the quick jump chose and gives the keyboard to Focus when it shows, else to the canvas, so the arrows walk on from it. */
function jumpTo(id: string): void {
  selectCard(id);
  detach(giveKeyboard());
}

function jumpInto(id: string): void {
  openFocus(id);
  detach(giveKeyboard());
}
provide(COMPONENTS_PROJECT, {
  compositions: compositions.list,
  placesOf,
  elsewhereOf,
  usedOf,
  selected: computed(() => canvas.selected.value?.composition),
  select: (composition) =>
    canvas.select({ card: COMPOSITIONS_CARD, composition }),
  sketches: computed(() => (spec.value ? mockupSketches(spec.value) : [])),
  goTo,
  convert: (pointer) => {
    converting.value = pointer;
  },
  compose,
});
const focused = computed(
  () => linkHovered.value ?? hovered.value ?? canvas.selected.value?.card,
);
const chain = computed(() =>
  focused.value ? canvas.cards.value.chain(focused.value) : undefined,
);

const graph = computed(() =>
  componentsGraph({
    cards: canvas.cards.value,
    compositions: compositions.list.value,
    placesOf,
    usages: usages.value,
    openMockup: props.workbench.name,
  }),
);
const focusNode = computed(() => {
  const id = canvas.focusNode.value;
  return id !== undefined && graph.value.node(id) ? id : undefined;
});
/** What the selection pill names: the node in Focus, else the card or composition selected on the canvas. */
const pill = computed(() => {
  const id = focusNode.value ?? selectedCard.value;
  if (id === undefined) return undefined;
  const card = canvas.cards.value.byId(id);
  const node = graph.value.node(id);
  const title = card ? titleOf(card) : node?.label;
  if (title === undefined) return undefined;
  return { id, title, icon: GRAPH_KIND_ICON[node?.kind ?? "composition"] };
});
const isCanvasCard = (id: string) =>
  !!canvas.cards.value.byId(id) || compositionOfCard(id) !== undefined;
watch(
  focusNode,
  (id) => {
    const selection = canvas.selected.value;
    if (!id || !isCanvasCard(id)) return;
    if (selection && selectionCard(selection) === id) return;
    canvas.select(selectionOfCard(id));
  },
  { immediate: true },
);
const reached = computed(() => canvasView.value?.reached?.cards);
const selectedVariant = computed(() => {
  const variant = canvas.selected.value?.variant;
  return variant && atomKey(variant.atom, variant.variant);
});

const isFocusByPointer = ref(false);

function openFocus(id: string, byPointer = false): void {
  if (!graph.value.node(id)) return;
  isFocusByPointer.value = byPointer;
  canvas.focusNode.value = id;
}

function leaveFocus(): void {
  canvas.focusNode.value = undefined;
}

watch(focusNode, (id, previous) => {
  if (id === undefined && previous !== undefined && isOpen.value) {
    detach(giveKeyboard());
  }
});

function isolatePill(): void {
  if (focusNode.value !== undefined) leaveFocus();
  else if (pill.value) openFocus(pill.value.id);
}

function select(next: ComponentsSelection | undefined): void {
  canvas.select(next);
  if (focusNode.value && next) openFocus(selectionCard(next));
}

const selectCard = (id: string) => select(selectionOfCard(id));

function pagesOf(card: ComponentCard): number {
  return new Set(
    cardUsages(card, usages.value).flatMap((usage) =>
      usage.kind === "mockup" ? [usage.page] : [],
    ),
  ).size;
}

function compose(name: string): void {
  const place = placesOf(name)[0];
  const path = spec.value && place && layoutPathOf(spec.value, place.pointer);
  if (!place || path === undefined) return;
  props.workbench.handoff.request({
    source: "custom-zone",
    prompt: t("dms.mockup.prompt_compose_component", {
      mockup: props.workbench.name,
      page: place.pageTitle,
      name,
    }),
    block: {
      mockup: props.workbench.name,
      page: place.page,
      path,
      type: "sketch",
    },
  });
}

function converted(pointer: string, node: MockupSpecNode): void {
  props.workbench.editing.edit({ kind: "replaceNode", pointer, node });
  listed.read().catch(() => undefined);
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
    class="grid min-h-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto]"
    data-dms-components-mode
  >
    <ComponentsOutline
      v-model:module="canvas.module.value"
      :cards="canvas.cards.value"
      :compositions="outlineCompositions"
      :selected="selectedCard"
      @select="selectCard"
      @focus="openFocus($event, true)"
    />
    <ComponentsQuickJump
      v-model:open="isJumping"
      :items="jumpItems"
      @select="jumpTo($event)"
      @focus="jumpInto($event)"
    />
    <div class="relative min-h-0 min-w-0">
      <ComponentsFocusView
        v-if="focusNode"
        ref="focusView"
        :center="focusNode"
        :graph="graph"
        :cards="canvas.cards.value"
        :compositions="compositions.list.value"
        :reach="reach ? reached : undefined"
        :variant="selectedVariant"
        :by-pointer="isFocusByPointer"
        :camera="canvas.focusCamera"
        :tool="viewerTool"
        @update:center="canvas.focusNode.value = $event"
        @pick="(card, pick) => canvas.select({ card, ...pick })"
        @exit="leaveFocus"
      />
      <ComponentsCanvas
        ref="canvasView"
        v-model:hovered="hovered"
        v-model:offscreen="offscreen"
        :canvas="canvas"
        :chain="chain"
        :focused="focused"
        :pages-of="pagesOf"
        :reach="reach"
        :tool="viewerTool"
        :is-covered="focusNode !== undefined"
        :samples="samples"
        @focus="openFocus"
      />
      <MockupSelectionPill
        v-if="pill && !isJumping"
        tab="components"
        :title="pill.title"
        :icon="pill.icon"
        :is-isolated="focusNode !== undefined"
        :has-action="canvas.selected.value !== undefined"
        @action="inspectorDrawer.collapsed.value = false"
        @isolate="isolatePill"
      />
      <MockupCanvasTools :workbench="workbench" view="components" />
    </div>
    <MockupRightDrawer
      v-if="canvas.selected.value || health.isOpen.value"
      :health="health"
      :layout="inspectorDrawer"
      :label="t('dms.mockup.design_system.components_inspector')"
      :open-label="t('dms.mockup.design_system.components_inspector_open')"
      icon="i-ph-sliders-horizontal"
      :short-label="t('dms.mockup.inspector')"
    >
      <ComponentsInspector
        :cards="canvas.cards.value"
        :design="design"
        :tuning="tuning"
        :selected="canvas.selected.value"
        :usages="usages"
        :offscreen="reach && !focusNode ? offscreen : 0"
        :compositions="compositions"
        :places-of="placesOf"
        :elsewhere-of="elsewhereOf"
        @select="select"
        @preview="reach = $event"
        @fit-reach="canvasView?.fitReach()"
        @hover="linkHovered = $event"
        @go-to="goTo($event)"
        @ask="ask($event)"
      />
    </MockupRightDrawer>
    <MockupConvertModal
      v-if="spec"
      v-model:pointer="converting"
      :spec="spec"
      @converted="converted"
    />
  </div>
</template>
