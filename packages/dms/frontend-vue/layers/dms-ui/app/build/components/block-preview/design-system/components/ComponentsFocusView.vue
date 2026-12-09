<script setup lang="ts">
import { useResizeObserver } from "@vueuse/core";
import {
  computed,
  h,
  nextTick,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
  type FunctionalComponent,
} from "vue";
import { rectIn } from "../../../../composables/block-preview/componentsReach";
import type { FocusCamera } from "../../../../composables/block-preview/useComponentsCanvas";
import { injectDesignSurface } from "../../../../composables/block-preview/useDesignSurface";
import type { CanvasTool } from "../../../../../components/flow-canvas/useCanvasTool";
import type { OverviewFrame } from "../../../../utils/mockupOverview";
import { drawComposition } from "../../../../composition/drawComposition";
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
  FOCUS_DEPTHS,
  travel,
  visit,
  type FocusDepth,
  type FocusPlace,
} from "../../../../utils/componentsFocus";
import type {
  ComponentsGraph,
  GraphNode,
} from "../../../../utils/componentsGraph";
import {
  compositionOfCard,
  type CanvasCards,
} from "../../../../utils/designComposition";
import { useCardTitle } from "../../../../composables/block-preview/useCardTitle";
import type {
  RegistryVariant,
  SampleState,
} from "../../../../utils/designRegistry";
import { isFieldKey } from "../../../../../components/flow-canvas/canvasKeys";
import { focusByPointer } from "../../../../utils/pointerFocus";
import type { ProjectComposition } from "../../../../utils/projectCompositions";
import MockupCanvas from "../../MockupCanvas.vue";
import ComponentCard from "./ComponentCard.vue";
import ReachTint from "./ReachTint.vue";

/**
 * Focus, the Components mode's second view: the node in focus at its natural
 * size in the middle, what it is made of on the left and what uses it on the
 * right, a column per step up to the depth chosen, each link drawn. It is drawn
 * on a pannable, zoomable canvas of its own (`MockupCanvas`, with the
 * `camera` the toolbar drives), which frames the node and its nearest columns
 * as it opens and when the node or the depth changes, and which a fit frames
 * again. Left and Right follow a link, Up and Down go through the column the
 * node was picked in, Alt with Left or Right walks the path, which the bar
 * shows with back and forward, and Escape returns to the Overview; a key
 * Focus does not take falls to the canvas, whose arrows pan. What a hovered
 * "Apply to" choice reaches is tinted as on the Overview.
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
const depth = ref<FocusDepth>(1);
watch(center, (id) => {
  if (id !== focusCenter(place.value)) place.value = visit(place.value, id);
});
watch(place, (next) => {
  center.value = focusCenter(next);
});

const node = computed(() => props.graph.node(center.value));
const columns = computed(() => {
  const sides = focusSides(props.graph, center.value, depth.value);
  return [
    ...sides.parts
      .map((nodes, index) => ({ at: -(index + 1), nodes }))
      .reverse(),
    { at: 0, nodes: node.value ? [node.value] : [] },
    ...sides.users.map((nodes, index) => ({ at: index + 1, nodes })),
  ];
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
  const name = compositionOfCard(center.value);
  return props.compositions.find((entry) => entry.name === name);
});

const label = (entry: GraphNode) => {
  const found = props.cards.byId(entry.id);
  return found ? titleOf(found) : entry.label;
};
const KIND_ICON: Record<GraphNode["kind"], string> = {
  atom: "i-ph-atom",
  molecule: "i-ph-hexagon",
  organism: "i-ph-tree-structure",
  composition: "i-ph-stack",
  "registry-atom": "i-ph-puzzle-piece",
  page: "i-ph-browser",
  builder: "i-ph-file-code",
  mockup: "i-ph-browsers",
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
const content = useTemplateRef<HTMLElement>("content");
const links = shallowRef<string[]>([]);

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
  const paths: string[] = [];
  for (const { part, whole } of focusLinks(props.graph, columns.value)) {
    const from = at(part.at, part.id);
    const to = at(whole.at, whole.id);
    if (!from || !to) continue;
    paths.push(
      focusLinkPath(
        rectIn(from, root),
        rectIn(to, root),
        part.at === whole.at ? part.at : undefined,
      ),
    );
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

watch([center, depth, () => props.graph], async () => {
  await nextTick();
  lay();
});
watch([center, depth], async () => {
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
watch([center, depth], async () => {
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

const Drawn: FunctionalComponent<{ entry: ProjectComposition }> = ({
  entry,
}) =>
  entry.tree === undefined
    ? h("p", { class: "text-warning text-sm" }, entry.invalid)
    : drawComposition(entry.tree, resolveDmsComponent);
Drawn.props = ["entry"];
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
    <nav
      class="bg-default border-default flex min-w-0 items-center gap-1 border-b px-3 py-1.5 text-xs"
      :aria-label="t(`${K}.focus_path`)"
    >
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-ph-arrow-left"
        :aria-label="t(`${K}.focus_back`)"
        :disabled="place.at === 0"
        data-dms-focus-back
        @click="step(place.at - 1)"
      />
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-ph-arrow-right"
        :aria-label="t(`${K}.focus_forward`)"
        :disabled="place.at >= place.trail.length - 1"
        data-dms-focus-forward
        @click="step(place.at + 1)"
      />
      <ol class="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        <li
          v-for="(entry, index) in place.trail"
          :key="index"
          class="flex shrink-0 items-center gap-1"
        >
          <UIcon
            v-if="index"
            name="i-ph-caret-right"
            class="text-dimmed size-3"
          />
          <UButton
            color="neutral"
            variant="ghost"
            class="rounded-sm px-1.5 py-0.5 text-xs font-normal"
            :class="
              index === place.at
                ? 'bg-elevated text-highlighted font-medium'
                : 'text-muted hover:text-highlighted'
            "
            :aria-current="index === place.at ? 'step' : undefined"
            :data-dms-focus-step="entry.id"
            @click="step(index)"
          >
            {{ graph.node(entry.id) ? label(graph.node(entry.id)!) : entry.id }}
          </UButton>
        </li>
      </ol>
      <span class="text-muted shrink-0">{{ t(`${K}.focus_depth`) }}</span>
      <UFieldGroup size="xs">
        <UButton
          v-for="level in FOCUS_DEPTHS"
          :key="level"
          color="neutral"
          :variant="depth === level ? 'subtle' : 'ghost'"
          :aria-pressed="depth === level"
          :label="level === 'all' ? t(`${K}.focus_depth_all`) : String(level)"
          :data-dms-focus-depth="level"
          @click="depth = level"
        />
      </UFieldGroup>
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-ph-x"
        :aria-label="t(`${K}.focus_exit`)"
        data-dms-focus-exit
        @click="emit('exit')"
      />
    </nav>
    <MockupCanvas
      ref="canvasView"
      class="focus-visible:ring-primary relative min-h-0 flex-1 focus-visible:ring-2 focus-visible:ring-inset"
      :camera="camera"
      :tool="tool"
      :label="t(`${K}.focus_canvas_label`)"
      :is-open="camera.isOpen.value"
      :claims-key="onKey"
      :takes-focus="false"
      :class="surface.binding.value.class"
      :style="surface.binding.value.style"
      data-dms-focus-stage
      data-dms-design-surface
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
          <path
            v-for="(path, index) in links"
            :key="index"
            :d="path"
            fill="none"
            stroke="var(--ui-primary)"
            stroke-opacity="0.5"
            stroke-width="1.5"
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
              <article
                v-else-if="composition"
                class="w-136"
                :aria-label="composition.name"
              >
                <p class="text-highlighted pb-2 text-xs font-medium">
                  {{ composition.name }}
                </p>
                <div
                  class="bg-default text-default ring-primary relative isolate min-h-48 overflow-hidden rounded-lg p-5 shadow-sm ring-2"
                >
                  <div class="pointer-events-none">
                    <Drawn :entry="composition" />
                  </div>
                  <ReachTint
                    v-if="reach?.get(center)"
                    :reach="reach.get(center)!"
                  />
                </div>
              </article>
              <div
                v-else-if="node"
                class="bg-default ring-primary flex items-center gap-3 rounded-lg px-5 py-4 ring-2"
              >
                <UIcon :name="KIND_ICON[node.kind]" class="text-muted size-5" />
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
            class="flex w-56 shrink-0 flex-col gap-2"
            :data-dms-focus-column="column.at"
          >
            <h3 class="text-muted px-1 text-xs font-medium">
              {{ heading(column.at) }}
            </h3>
            <DmsRowButton
              v-for="entry in column.nodes"
              :key="entry.id"
              class="bg-default ring-default hover:bg-default hover:ring-accented gap-2 rounded-md px-3 py-2 text-xs ring-1"
              :data-reached="reach?.has(entry.id) || undefined"
              :data-dms-focus-node="entry.id"
              @click="go(entry.id, column.nodes)"
            >
              <UIcon
                :name="KIND_ICON[entry.kind]"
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
          </section>
        </template>
      </div>
    </MockupCanvas>
  </div>
</template>

<style scoped>
[data-dms-focus-center] :deep([data-dms-canvas-tile]) {
  display: none;
}

[data-dms-focus-node][data-reached] {
  background: color-mix(in oklab, var(--ui-primary) 16%, var(--ui-bg));
  --tw-ring-color: var(--ui-primary);
}
</style>
