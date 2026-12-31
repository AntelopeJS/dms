import { computed, ref, watch, type Ref, type WritableComputedRef } from "vue";
import type { MockupPageState, MockupState } from "../../utils/mockup";
import { layoutFlow, type FlowFrame } from "../../utils/mockupFlowLayout";
import {
  flowGroups,
  flowsInSpace,
  stepPictureId,
  type MockupFlowStep,
} from "../../utils/mockupFlows";
import type { MockupMode } from "../../utils/mockupModes";
import { framesBounds } from "../../utils/mockupOverview";
import {
  pageInState,
  statePageId,
  type MockupPicture,
} from "../../utils/mockupPageStates";
import { useCanvasCamera } from "./useCanvasCamera";
import type { MockupOverview } from "./useMockupOverview";

/** The room kept between the viewport's edges and the steps a fit shows. */
const FIT_PADDING_PX = 72;

/** How many main steps a flow opens on, as large as their texts read. */
const OPENING_STEPS = 3;

interface FlowsOptions {
  /** The mockup's name, which keeps the canvas's camera apart from another mockup's. */
  name: string;
  /** The editor's mode: the tab shows in `flows`, which opening a flow switches to. */
  mode: Ref<MockupMode>;
  /** The mockup on screen, whose `flows` the tab lists. */
  shown: Readonly<Ref<MockupState | undefined>>;
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  /** The space shown, none for every space: a flow over two spaces shows in both. */
  space: Readonly<Ref<string | undefined>>;
  /** The flow shown, as the URL names it. */
  flow: WritableComputedRef<string | undefined>;
  /** The diagram: the height each picture was drawn at, by the id it is kept under, and where a step's page is shown. */
  overview: Pick<
    MockupOverview,
    "heightOf" | "isOpen" | "viewport" | "pick" | "focus"
  >;
  /** Opens the diagram, for no page. */
  openPage: (page: undefined) => void;
}

/** What a step draws, when it draws a page the mockup has: the page in the step's state, under the id its picture is kept by. */
function pictureOf(
  step: MockupFlowStep,
  pageById: ReadonlyMap<string, MockupPageState>,
): MockupPicture | undefined {
  const host = pageById.get(step.page);
  if (!host || step.missing) return undefined;
  if (step.state === undefined) return { page: host, host: host.id };
  const drawn = pageInState(host, step.state);
  return {
    page: { ...drawn, id: statePageId(host.id, step.state) },
    host: host.id,
  };
}

/** The frames' box with the texts above them. */
function withTexts(frames: readonly FlowFrame[]) {
  const bounds = framesBounds(frames);
  if (!bounds) return undefined;
  const head = Math.max(0, ...frames.map((frame) => frame.head));
  return { ...bounds, y: bounds.y - head, height: bounds.height + head };
}

/**
 * The Flows tab: the flows of the space shown by role and chapter, the one
 * shown, its steps laid out on a canvas of its own, and the step picked. A
 * flow opens on its first steps, as large as their texts read, or on the step
 * of the page it was opened for; the fit shows all of it. A step's page shows
 * picked on the diagram once the diagram is drawn.
 */
export function useMockupFlows(options: FlowsOptions) {
  const { mode, flow: selected, overview } = options;
  const isOpen = computed(() => mode.value === "flows");
  const all = computed(() => options.shown.value?.flows ?? []);
  const pageById = computed(
    () => new Map(options.pages.value.map((page) => [page.id, page])),
  );
  const spaceOf = computed(
    () => new Map(options.pages.value.map((page) => [page.id, page.space])),
  );
  const shown = computed(() =>
    flowsInSpace(all.value, spaceOf.value, options.space.value),
  );
  const groups = computed(() => flowGroups(shown.value));
  const flow = computed(
    () => shown.value.find(({ id }) => id === selected.value) ?? shown.value[0],
  );
  const layout = computed(() =>
    flow.value
      ? layoutFlow(
          flow.value,
          (step) =>
            overview.heightOf(stepPictureId(step)) ??
            overview.heightOf(step.page) ??
            0,
        )
      : { frames: [], arrows: [] },
  );
  const frames = computed(() => layout.value.frames);
  const { viewport, ...camera } = useCanvasCamera({
    mockup: options.name,
    canvas: "flows",
    isOpen,
    frames,
    fitPadding: ref(FIT_PADDING_PX),
    revealPadding: FIT_PADDING_PX,
  });
  const picked = ref<string>();

  let aimed: string | undefined;
  let waiting: string | undefined;
  function aim(): void {
    const id = flow.value?.id;
    if (!isOpen.value || !viewport.hasSize.value || id === undefined) return;
    if (waiting === undefined && id === aimed) return;
    const frame = frames.value.find(({ step }) => step.page === waiting);
    waiting = undefined;
    picked.value = frame?.id;
    const opening = frames.value.filter(({ number }) => number !== undefined);
    const box = withTexts(frame ? [frame] : opening.slice(0, OPENING_STEPS));
    if (box && camera.fit(box)) aimed = id;
  }
  watch([() => flow.value?.id, isOpen, viewport.hasSize], aim, {
    immediate: true,
  });

  let diagramPage: string | undefined;
  function focusDiagram(): void {
    if (diagramPage === undefined || !overview.isOpen.value) return;
    if (!overview.viewport.value.width) return;
    overview.pick(diagramPage);
    overview.focus(diagramPage);
    diagramPage = undefined;
  }
  watch([overview.isOpen, () => overview.viewport.value.width], focusDiagram);

  const pictures = computed(() =>
    frames.value.flatMap(({ step }) => {
      const picture = pictureOf(step, pageById.value);
      return picture ? [picture] : [];
    }),
  );

  return {
    ...camera,
    viewport: viewport.size,
    /** Every flow of the mockup, in the spec's order. */
    all,
    /** The flows of the space shown. */
    shown,
    groups,
    flow,
    frames,
    arrows: computed(() => layout.value.arrows),
    pictures,
    picked,
    pickedFrame: computed(() =>
      frames.value.find(({ id }) => id === picked.value),
    ),
    pick: (frame: FlowFrame | undefined) => {
      picked.value = frame?.id;
    },
    /** Shows the flow `id` on the Flows tab, on the step of the page `page` when one is named. */
    open: (id: string, page?: string) => {
      mode.value = "flows";
      waiting = page;
      selected.value = id;
      aim();
    },
    /** Shows the page `page` picked on the diagram. */
    showInDiagram: (page: string) => {
      diagramPage = page;
      options.openPage(undefined);
      focusDiagram();
    },
  };
}

export type MockupFlows = ReturnType<typeof useMockupFlows>;
