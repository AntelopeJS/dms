<script setup lang="ts">
import { useResizeObserver } from "@vueuse/core";
import {
  computed,
  nextTick,
  onMounted,
  provide,
  shallowRef,
  useId,
  useTemplateRef,
  watch,
} from "vue";
import {
  COMPONENT_PREVIEWS,
  PREVIEW_TILE_ZOOM,
} from "../../../../composables/block-preview/componentPreviews";
import type { ComponentSamples } from "../../../../composables/block-preview/useComponentSamples";
import { createMountQueue } from "../../../../utils/mountQueue";
import { rectIn } from "../../../../composables/block-preview/componentsReach";
import type { FocusCamera } from "../../../../composables/block-preview/useComponentsCanvas";
import { injectDesignSurface } from "../../../../composables/block-preview/useDesignSurface";
import type { CanvasTool } from "../../../../../components/flow-canvas/useCanvasTool";
import type { OverviewFrame } from "../../../../utils/mockupOverview";
import type { CardReach } from "../../../../utils/canvasReach";
import {
  focusCenter,
  focusColumnFrame,
  focusKey,
  focusLinkPath,
  focusLinks,
  focusOn,
  focusSides,
  FOCUS_CENTER_FRAME,
  travel,
  visit,
  type FocusPlace,
} from "../../../../utils/componentsFocus";
import {
  GRAPH_KIND_ICON,
  type ComponentsGraph,
  type GraphNode,
} from "../../../../utils/componentsGraph";
import {
  compositionOfCard,
  type CanvasCards,
  type ComponentCard as CanvasCard,
} from "../../../../utils/designComposition";
import { useCardTitle } from "../../../../composables/block-preview/useCardTitle";
import type {
  RegistryVariant,
  SampleState,
} from "../../../../utils/designRegistry";
import { isFieldKey } from "../../../../../components/flow-canvas/canvasKeys";
import { linkHead, type MockupLinkState } from "../../../../utils/canvasLinks";
import { focusByPointer } from "../../../../utils/pointerFocus";
import type { ProjectComposition } from "../../../../utils/projectCompositions";
import MockupCanvas from "../../MockupCanvas.vue";
import MockupCanvasClose from "../../MockupCanvasClose.vue";
import MockupLinkHeads from "../../MockupLinkHeads.vue";
import MockupShortcutTip from "../../MockupShortcutTip.vue";
import ComponentCard from "./ComponentCard.vue";
import FocusComposition from "./FocusComposition.vue";

/**
 * Focus, the Components mode's second view: the node in focus at its natural
 * size in the middle, what it is made of on the left and what uses it on the
 * right, a column per step, each link drawn as every link of the canvases
 * is (`MockupLinkHeads`), lit where it touches the node. It is drawn on a
 * pannable, zoomable canvas of its own (`MockupCanvas`, with the `camera`
 * the toolbar drives), which frames the node and its nearest columns as it
 * opens and when the node changes, and which a fit frames again. Left and Right follow a
 * link, Up and Down go through the column the node was picked in, Alt with
 * Left or Right walks the path, a round Back button at the top start steps
 * back along it, and Escape or the round ✕ at the top end returns to the
 * Overview; a key Focus does not take falls to the canvas, whose arrows pan.
 * What a hovered "Apply to" choice reaches is tinted as on the Overview.
 */
const props = defineProps<{
  graph: ComponentsGraph;
  cards: CanvasCards;
  compositions: readonly ProjectComposition[];
  /** What a hovered "Apply to" choice reaches, by canvas card. */
  reach: ReadonlyMap<string, CardReach> | undefined;
  /** The `atom:variant` the inspector tunes. */
  variant: string | undefined;
  /** Focus was opened with the pointer: its stage takes the keyboard with no ring. */
  byPointer: boolean;
  /** The camera of the Focus canvas, which the toolbar drives while Focus is on. */
  camera: FocusCamera;
  /** The viewer's tool: a left drag pans while its Hand is chosen or Space is held. */
  tool: CanvasTool;
  /** What the block cards draw their live previews with. */
  samples: ComponentSamples;
}>();
const center = defineModel<string>("center", { required: true });
const emit = defineEmits<{
  exit: [];
  pick: [card: string, pick: { variant: RegistryVariant; state: SampleState }];
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
const surface = injectDesignSurface();

const place = shallowRef<FocusPlace>(focusOn(center.value));
watch(center, (id) => {
  if (id !== focusCenter(place.value)) place.value = visit(place.value, id);
});
watch(place, (next) => {
  center.value = focusCenter(next);
});

/** What a node of Focus is drawn as: its canvas card, else its project composition, else a tile. */
type FocusDrawing =
  | { kind: "card"; card: CanvasCard }
  | { kind: "composition"; composition: ProjectComposition }
  | { kind: "tile" };

function drawingOf(id: string): FocusDrawing {
  const found = props.cards.byId(id);
  if (found) return { kind: "card", card: found };
  const name = compositionOfCard(id);
  const drawn = props.compositions.find((entry) => entry.name === name);
  return drawn ? { kind: "composition", composition: drawn } : { kind: "tile" };
}

const node = computed(() => props.graph.node(center.value));
const columns = computed(() => {
  const sides = focusSides(props.graph, center.value);
  return [
    ...sides.parts
      .map((nodes, index) => ({ at: -(index + 1), nodes }))
      .reverse(),
    { at: 0, nodes: node.value ? [node.value] : [] },
    ...sides.users.map((nodes, index) => ({ at: index + 1, nodes })),
  ].map((column) => ({
    ...column,
    entries: column.nodes.map((entry) => ({
      entry,
      drawing: drawingOf(entry.id),
    })),
  }));
});
const heading = (at: number) =>
  t(
    at < 0
      ? at === -1
        ? `${K}.made_of`
        : `${K}.focus_parts_further`
      : at === 1
        ? `${K}.used_by`
        : `${K}.focus_users_further`,
  );
const titleOf = useCardTitle();
const card = computed(() => props.cards.byId(center.value));
const composition = computed(() => {
  const drawing = drawingOf(center.value);
  return drawing.kind === "composition" ? drawing.composition : undefined;
});

const label = (entry: GraphNode) => {
  const found = props.cards.byId(entry.id);
  return found ? titleOf(found) : entry.label;
};

function go(id: string, siblings: readonly GraphNode[]): void {
  if (id === center.value) return;
  place.value = visit(
    place.value,
    id,
    siblings.map((entry) => entry.id),
  );
}

function step(at: number): void {
  place.value = travel(place.value, at) ?? place.value;
}

const taken = new WeakSet<KeyboardEvent>();

function onKey(event: KeyboardEvent): boolean {
  if (taken.has(event)) return true;
  if (isFieldKey(event.target) || event.metaKey || event.ctrlKey) return false;
  if (event.key === "Escape") emit("exit");
  else {
    const next = focusKey(props.graph, place.value, event);
    if (!next) return false;
    place.value = next;
    showKeyboard();
  }
  taken.add(event);
  event.preventDefault();
  return true;
}

function showKeyboard(): void {
  const element = stage.value;
  if (
    document.activeElement !== element ||
    element?.matches(":focus-visible")
  ) {
    return;
  }
  element?.blur();
  focusStage();
}

const canvasView =
  useTemplateRef<InstanceType<typeof MockupCanvas>>("canvasView");
const stage = computed(() => canvasView.value?.viewport ?? null);
provide(COMPONENT_PREVIEWS, {
  sampleOf: (type) => props.samples.byType.value.get(type),
  blockTypes: props.samples.blockTypes,
  root: stage,
  isTile: computed(() => props.camera.camera.value.zoom < PREVIEW_TILE_ZOOM),
  queue: createMountQueue(),
});
const content = useTemplateRef<HTMLElement>("content");
/** A drawn link of Focus, named `<part>><whole>`. */
interface FocusLink {
  key: string;
  d: string;
  state: MockupLinkState;
}
const links = shallowRef<FocusLink[]>([]);
const headsId = useId();

function drawLinks(): void {
  const root = content.value;
  if (!root) return;
  const placed = new Map<string, HTMLElement>();
  for (const element of root.querySelectorAll<HTMLElement>(
    "[data-dms-focus-node]",
  )) {
    const column = element.closest<HTMLElement>("[data-dms-focus-column]");
    placed.set(
      `${column?.dataset.dmsFocusColumn}/${element.dataset.dmsFocusNode}`,
      element,
    );
  }
  const at = (column: number, id: string) => placed.get(`${column}/${id}`);
  const paths: FocusLink[] = [];
  for (const { part, whole } of focusLinks(props.graph, columns.value)) {
    const from = at(part.at, part.id);
    const to = at(whole.at, whole.id);
    if (!from || !to) continue;
    paths.push({
      key: `${part.id}>${whole.id}`,
      d: focusLinkPath(
        rectIn(from, root),
        rectIn(to, root),
        part.at === whole.at ? part.at : undefined,
      ),
      state: part.at === 0 || whole.at === 0 ? "lit" : "rest",
    });
  }
  links.value = paths;
}

function measureFrames(): OverviewFrame[] {
  const root = content.value;
  const middle = root?.querySelector<HTMLElement>("[data-dms-focus-center]");
  if (!root || !middle) return [];
  return [
    { id: FOCUS_CENTER_FRAME, rect: rectIn(middle, root) },
    ...[...root.querySelectorAll<HTMLElement>("[data-dms-focus-column]")].map(
      (column) => ({
        id: focusColumnFrame(Number(column.dataset.dmsFocusColumn)),
        rect: rectIn(column, root),
      }),
    ),
  ];
}

function lay(): void {
  drawLinks();
  props.camera.place(measureFrames());
}

watch([center, () => props.graph], async () => {
  await nextTick();
  lay();
});
watch(center, async () => {
  await nextTick();
  props.camera.fitAll();
});
useResizeObserver(content, lay);
function focusStage(byPointer = false): void {
  if (byPointer) focusByPointer(stage.value);
  else stage.value?.focus({ preventScroll: true });
}

const TAKES_KEYBOARD =
  "button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])";

function onPress(event: MouseEvent): void {
  const target = event.target instanceof Element ? event.target : null;
  const owner = target?.closest(TAKES_KEYBOARD);
  if (owner && owner !== stage.value) return;
  event.preventDefault();
  stage.value?.blur();
  focusStage(true);
}

function onRegionFocus(event: FocusEvent): void {
  if (event.target === region.value) focusStage(true);
}
defineExpose({ focus: (byPointer = false) => focusStage(byPointer) });
const region = useTemplateRef<HTMLElement>("region");
watch(center, async () => {
  await nextTick();
  const active = document.activeElement;
  const isKept =
    active instanceof HTMLElement &&
    !active.matches(":disabled") &&
    (region.value?.contains(active) || isFieldKey(active));
  if (!isKept) focusStage();
});
onMounted(async () => {
  await nextTick();
  focusStage(props.byPointer);
  lay();
  props.camera.fitAll();
});
</script>

<template>
  <div
    ref="region"
    class="bg-muted absolute inset-0 z-20 flex flex-col"
    :aria-label="t(`${K}.focus_label`, { name: node ? label(node) : center })"
    role="region"
    tabindex="-1"
    data-dms-focus-view
    @keydown="onKey"
    @mousedown="onPress"
    @focus="onRegionFocus"
  >
    <MockupCanvas
      ref="canvasView"
      class="focus-visible:ring-primary relative min-h-0 flex-1 focus-visible:ring-2 focus-visible:ring-inset"
      :camera="camera"
      :tool="tool"
      :label="t(`${K}.focus_canvas_label`)"
      :is-open="camera.isOpen.value"
      :claims-key="onKey"
      :takes-focus="false"
      data-dms-focus-stage
    >
      <div
        ref="content"
        class="relative flex w-max items-center gap-24 p-16"
        data-dms-focus-content
      >
        <svg
          class="pointer-events-none absolute inset-0 size-full overflow-visible"
          aria-hidden="true"
        >
          <MockupLinkHeads :id="headsId" />
          <path
            v-for="path in links"
            :key="path.key"
            class="dms-mockup-link"
            :d="path.d"
            :marker-end="linkHead(headsId, path.state)"
            :data-state="path.state"
            :data-dms-focus-link="path.key"
          />
        </svg>
        <template v-for="column in columns" :key="column.at">
          <section
            v-if="column.at === 0"
            class="flex shrink-0 flex-col items-center"
            data-dms-focus-column="0"
          >
            <div :data-dms-focus-node="center" :data-dms-focus-center="center">
              <ComponentCard
                v-if="card"
                :card="card"
                :pages="0"
                :variant="variant"
                :focused-cell="undefined"
                :is-selected="true"
                :reach="reach?.get(center)"
                :is-linked="false"
                :is-dimmed="false"
                @select="$event && emit('pick', center, $event)"
              />
              <FocusComposition
                v-else-if="composition"
                :entry="composition"
                :reach="reach?.get(center)"
                :is-center="true"
              />
              <div
                v-else-if="node"
                class="bg-default ring-primary flex items-center gap-3 rounded-lg px-5 py-4 ring-2"
                :class="surface.binding.value.class"
                :style="surface.binding.value.style"
                data-dms-design-surface
              >
                <UIcon
                  :name="GRAPH_KIND_ICON[node.kind]"
                  class="text-muted size-5"
                />
                <span class="flex flex-col">
                  <span class="text-highlighted text-sm font-medium">
                    {{ label(node) }}
                  </span>
                  <span class="text-muted text-xs">
                    {{ t(`${K}.focus_kind_${node.kind}`) }}
                  </span>
                </span>
              </div>
            </div>
          </section>
          <section
            v-else
            class="flex shrink-0 flex-col gap-10"
            :class="column.at < 0 ? 'items-end' : 'items-start'"
            :data-dms-focus-column="column.at"
          >
            <h3 class="text-muted px-1 text-xs font-medium">
              {{ heading(column.at) }}
            </h3>
            <template
              v-for="{ entry, drawing } in column.entries"
              :key="entry.id"
            >
              <div
                v-if="drawing.kind === 'card'"
                :data-dms-focus-node="entry.id"
              >
                <ComponentCard
                  :card="drawing.card"
                  :pages="0"
                  :variant="undefined"
                  :focused-cell="undefined"
                  :is-selected="false"
                  :reach="reach?.get(entry.id)"
                  :is-linked="false"
                  :is-dimmed="false"
                  @select="go(entry.id, column.nodes)"
                />
              </div>
              <div
                v-else-if="drawing.kind === 'composition'"
                class="cursor-pointer"
                :data-dms-focus-node="entry.id"
                @click="go(entry.id, column.nodes)"
              >
                <FocusComposition
                  :entry="drawing.composition"
                  :reach="reach?.get(entry.id)"
                  :is-center="false"
                />
              </div>
              <DmsRowButton
                v-else
                class="bg-default ring-default hover:bg-default hover:ring-accented w-56 gap-2 rounded-md px-3 py-2 text-xs ring-1"
                :class="surface.binding.value.class"
                :style="surface.binding.value.style"
                :data-reached="reach?.has(entry.id) || undefined"
                :data-dms-focus-node="entry.id"
                data-dms-design-surface
                @click="go(entry.id, column.nodes)"
              >
                <UIcon
                  :name="GRAPH_KIND_ICON[entry.kind]"
                  class="text-muted size-4 shrink-0"
                />
                <span class="flex min-w-0 flex-col">
                  <span class="text-highlighted truncate font-medium">
                    {{ label(entry) }}
                  </span>
                  <span class="text-muted truncate">
                    {{ t(`${K}.focus_kind_${entry.kind}`) }}
                  </span>
                </span>
              </DmsRowButton>
            </template>
          </section>
        </template>
      </div>
    </MockupCanvas>
    <MockupShortcutTip v-if="place.at > 0" :label="t(`${K}.focus_back`)">
      <UButton
        size="xl"
        color="neutral"
        variant="outline"
        icon="i-ph-arrow-left"
        class="absolute start-3 top-3 z-40 rounded-full shadow-md"
        :aria-label="t(`${K}.focus_back`)"
        data-dms-focus-back
        @click="step(place.at - 1)"
      />
    </MockupShortcutTip>
    <MockupCanvasClose
      :label="t(`${K}.focus_exit`)"
      data-dms-focus-exit
      @close="emit('exit')"
    />
  </div>
</template>

<style scoped>
[data-dms-focus-node] :deep([data-dms-canvas-tile]) {
  display: none;
}

[data-dms-focus-node][data-reached] {
  background: color-mix(in oklab, var(--ui-primary) 16%, var(--ui-bg));
  --tw-ring-color: var(--ui-primary);
}
</style>
