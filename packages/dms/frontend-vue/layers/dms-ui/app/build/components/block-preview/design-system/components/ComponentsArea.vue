<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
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
import { followNode } from "../../../../composables/block-preview/mockupAdoptedPointer";
import { useCodeUsages } from "../../../../composables/block-preview/useCodeUsages";
import { useComponentsDesign } from "../../../../composables/block-preview/useComponentsDesign";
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
import {
  componentsGraph,
  GRAPH_KIND_ICON,
} from "../../../../utils/componentsGraph";
import { atomKey } from "../../../../utils/atomKey";
import { IN_BLOCK_PREVIEW_KEY } from "../../../../utils/previewFixturesOnly";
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
import { useInspectorRail } from "../../../../composables/block-preview/useInspectorRail";
import { variantLabel } from "../../../../utils/designComponents";
import { variantSelectionName } from "../../../../utils/mockupInspectorRail";
import {
  type AtomUsage,
  compositionPlaces,
  mockupAtomUsages,
  mockupSketches,
  withConvertedSketches,
} from "../../../../utils/mockupAtomUsage";
import {
  layoutPathOf,
  type MockupSpecNode,
} from "../../../../utils/mockupSpec";
import MockupCanvasTools from "../../MockupCanvasTools.vue";
import MockupConvertModal from "../../MockupConvertModal.vue";
import MockupDrawer from "../../MockupDrawer.vue";
import MockupHealthPanel from "../../MockupHealthPanel.vue";
import MockupHistoryPanel from "../../MockupHistoryPanel.vue";
import MockupSelectionPill from "../../MockupSelectionPill.vue";
import ComponentsCanvas from "./ComponentsCanvas.vue";
import ComponentsFocusView from "./ComponentsFocusView.vue";
import ComponentsInspector from "./ComponentsInspector.vue";

/**
 * The components area of the Design system tab, to the right of its settings
 * panel: the canvas, which draws the design system's board (`board` slot,
 * `status` slot while it is not drawn) and then a lane of cards per level,
 * linked by composition, and the component inspector at the right. The design
 * system's history floats over the canvas's top left corner while it is open,
 * and Health over its top right. Atoms are tuned in
 * the inspector and every card made of them follows. The chain of the card
 * selected lights up both ways, and a hover lights none; while a choice of
 * "Apply to" is hovered, what it would change is tinted instead, and the
 * inspector offers to fit what is off screen. Usages come from the mockup's
 * spec and from the project's own Vue code, which the dev server counts again
 * after each hot update and each time the window takes the focus back. The
 * project's named compositions are read again each time the tab opens and
 * the window takes the focus back. Focus shows over the canvas, on the node
 * the URL keeps: the card or composition in focus is the one selected, so the
 * inspector follows it, and a card the inspector selects is taken into
 * focus. Each time the tab shows, and each time the mockup's search closes on
 * a component it picked, the keyboard goes to Focus when it is open, else to
 * the canvas. A sketch converts into a reusable component
 * from here as in Pages; a sketch converted shows at once as a composition to
 * compose, which the agent is asked to compose only on the person's request.
 * The canvas's `screen` slot, which floats over it, is filled by the owner.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();
const {
  components: canvas,
  design,
  designVersions: versions,
  editor,
  spec,
  mode,
  health,
  viewerTool,
} = props.workbench;
const samples = props.workbench.componentSamples;
const tuning = useComponentsDesign(design);
useForcedStates();

const reach = shallowRef<ReachTest>();
const offscreen = ref(0);
const canvasView =
  useTemplateRef<InstanceType<typeof ComponentsCanvas>>("canvasView");
const focusView =
  useTemplateRef<InstanceType<typeof ComponentsFocusView>>("focusView");
const { isOpen } = canvas;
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
followNode(editor.adoption, converting);
const usages = computed((): readonly AtomUsage[] => [
  ...(spec.value ? mockupAtomUsages(spec.value) : []),
  ...codeUsages.value,
]);
const goTo = useMockupGoTo({
  mode,
  openPage: (id) => props.workbench.openPage(id),
  pageIndex: props.workbench.pageIndex,
  spec,
  pages: props.workbench.pages,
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
const { t, te } = useI18n();
const titleOf = useCardTitle();
const railOf = useInspectorRail();
const usedOf = (composition: ProjectComposition): number =>
  placesOf(composition.name).length +
  elsewhereOf(composition.name).reduce((sum, entry) => sum + entry.places, 0);
const inspectorDrawer = useDrawerLayout(DRAWERS.componentsInspector);
const K = "dms.mockup.design_system";
const selectedCard = computed(() =>
  canvas.selected.value ? selectionCard(canvas.selected.value) : undefined,
);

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

const { takeKeyboard } = props.workbench.search;
takeKeyboard.value = () => detach(giveKeyboard());
onBeforeUnmount(() => {
  takeKeyboard.value = undefined;
});

provide(IN_BLOCK_PREVIEW_KEY, true);
provide(COMPONENTS_PROJECT, {
  compositions: compositions.list,
  placesOf,
  elsewhereOf,
  usedOf,
  selected: computed(() => canvas.selected.value?.composition),
  select: (composition) =>
    canvas.select({ card: COMPOSITIONS_CARD, composition }, { reveal: false }),
  sketches: computed(() => (spec.value ? mockupSketches(spec.value) : [])),
  goTo,
  convert: (pointer) => {
    converting.value = pointer;
  },
  compose,
});
const focused = computed(() => canvas.selected.value?.card);
const chain = computed(() =>
  focused.value ? canvas.cards.value.chain(focused.value) : undefined,
);

const graph = computed(() =>
  componentsGraph({
    cards: canvas.cards.value,
    compositions: compositions.list.value,
    placesOf,
  }),
);
const focusNode = computed(() => {
  const id = canvas.focusNode.value;
  return id !== undefined && graph.value.node(id) ? id : undefined;
});
const titleOfCard = (id: string): string | undefined => {
  const card = canvas.cards.value.byId(id);
  return card ? titleOf(card) : graph.value.node(id)?.label;
};
/** What the selection pill names: the node in Focus, else the card or composition selected on the canvas. */
const pill = computed(() => {
  const id = focusNode.value ?? selectedCard.value;
  if (id === undefined) return undefined;
  const title = titleOfCard(id);
  if (title === undefined) return undefined;
  const node = graph.value.node(id);
  return {
    id,
    title,
    icon: GRAPH_KIND_ICON[node?.kind ?? "composition"],
    canIsolate: node !== undefined,
  };
});
/** What the inspector's rail names: the atom and variant selected, else the card or composition. */
const selectionName = computed(() => {
  const selected = canvas.selected.value;
  if (!selected) return undefined;
  const title = titleOfCard(selectionCard(selected));
  const variant = selected.variant;
  if (!variant || title === undefined) return title;
  return variantSelectionName(
    title,
    variantLabel(variant.atom, variant.variant, t, te),
  );
});
const rail = computed(() => railOf(selectionName.value));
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
const sampleLabel = computed(() => {
  const selection = canvas.selected.value;
  const card = selection && canvas.cards.value.byId(selection.card);
  return selection?.sample && card?.kind === "block"
    ? samples.byCard.value
        .get(card.id)
        ?.find((tab) => tab.id === selection.sample)?.label
    : undefined;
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
  if (canvas.focusNode.value === previous) leaveFocus();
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
</script>

<template>
  <div
    class="grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto]"
    data-dms-components-mode
  >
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
        :shown="canvas.shown.value"
        :by-pointer="isFocusByPointer"
        :camera="canvas.focusCamera"
        :tool="viewerTool"
        :samples="samples"
        @update:center="canvas.focusNode.value = $event"
        @pick="(card, pick) => canvas.select({ card, ...pick })"
        @exit="leaveFocus"
      />
      <ComponentsCanvas
        ref="canvasView"
        v-model:offscreen="offscreen"
        :canvas="canvas"
        :chain="chain"
        :pages-of="pagesOf"
        :reach="reach"
        :tool="viewerTool"
        :is-covered="focusNode !== undefined"
        :samples="samples"
        :board-focus="health.focus.value"
        @focus="openFocus"
      >
        <template v-if="$slots.board" #board><slot name="board" /></template>
        <template v-if="$slots.status" #status><slot name="status" /></template>
        <template #screen><slot name="screen" /></template>
      </ComponentsCanvas>
      <MockupSelectionPill
        v-if="pill"
        tab="design"
        :title="pill.title"
        :icon="pill.icon"
        :is-isolated="focusNode !== undefined"
        :has-action="pill.id === selectedCard"
        :can-isolate="pill.canIsolate"
        @action="inspectorDrawer.collapsed.value = false"
        @isolate="isolatePill"
      />
      <MockupCanvasTools :workbench="workbench" view="design" />
      <MockupHistoryPanel
        v-if="versions.isOpen.value"
        side="left"
        :is-lowered="!!versions.previewing.value"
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
      <MockupHealthPanel
        v-if="health.isOpen.value"
        side="right"
        :health="health"
      />
    </div>
    <MockupDrawer
      side="right"
      :layout="inspectorDrawer"
      :label="t(`${K}.components_inspector`)"
      :open-label="t(`${K}.components_inspector_open`)"
      :close-label="t(`${K}.components_inspector_close`)"
      icon="i-ph-sliders-horizontal"
      :short-label="rail"
      :resize-label="t('dms.mockup.panel_resize')"
    >
      <ComponentsInspector
        :cards="canvas.cards.value"
        :design="design"
        :tuning="tuning"
        :selected="canvas.selected.value"
        :sample-label="sampleLabel"
        :usages="usages"
        :offscreen="reach && !focusNode ? offscreen : 0"
        :compositions="compositions"
        :places-of="placesOf"
        :elsewhere-of="elsewhereOf"
        @select="select"
        @preview="reach = $event"
        @fit-reach="canvasView?.fitReach()"
        @go-to="goTo($event)"
      />
    </MockupDrawer>
    <MockupConvertModal
      v-if="spec"
      v-model:pointer="converting"
      :editor="editor"
      @converted="converted"
    />
  </div>
</template>
