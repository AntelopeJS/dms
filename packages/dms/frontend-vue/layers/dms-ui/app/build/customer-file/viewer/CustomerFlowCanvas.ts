import {
  computed,
  defineComponent,
  h,
  provide,
  ref,
  type SetupContext,
  watch,
} from "vue";
import { rectStyle } from "../../utils/blockPreviewRects";
import { CANVAS_COVER_ATTRIBUTE } from "../../utils/canvasRoom";
import {
  type FlowFrame,
  flowArrowPath,
  flowBounds,
  flowTextScale,
  layoutFlow,
} from "../../utils/mockupFlowLayout";
import type { MockupFlow } from "../../utils/mockupFlows";
import {
  type CustomerFlow,
  type CustomerPage,
  fillText,
} from "../customerFile";
import type { CustomerTexts } from "../customerTexts";
import { canvasStage } from "./canvasChrome";
import { canvasListeners, useZoomKeys } from "./canvasTool";
import { cursorMarks } from "./cursors";
import {
  CANVAS_PROPS,
  type CanvasEvents,
  type CanvasProps,
  heightIn,
} from "./CustomerDiagram";
import { thumbnail } from "./CustomerPageStates";
import { pinLayer, pinsByPage } from "./CustomerPageView";
import { icon } from "./icons";
import { IMAGE_SCREEN } from "./images";
import { useDiagramCamera } from "./useDiagramCamera";

/** The least zoom a flow opens at: a longer flow opens on its first steps, and the reader pans to the rest. */
const FLOW_OPEN_ZOOM = 0.2;

/** The ids of the arrow heads: of the main row, and of a branch, drawn in the accent colour as the Studio draws it. */
const HEADS = {
  main: "cf-flow-arrow",
  branch: "cf-flow-branch-arrow",
} as const;

/** `flow` as the Studio lays it out, its steps by the id of the picture each shows. */
export const asLaidOut = (flow: CustomerFlow): MockupFlow => ({
  ...flow,
  description: flow.description ?? "",
});

interface StepOptions {
  page: CustomerPage | undefined;
  count: number;
  texts: CustomerTexts;
  onOpen: () => void;
}

/** One step: what the person does above its picture, its page and state under it, and how many comments it has. */
function stepFrame(
  frame: FlowFrame,
  { page, count, texts, onOpen }: StepOptions,
) {
  const { step, number, when } = frame;
  const title = page?.stateOf ?? page?.title ?? step.page;
  const state = page?.stateOf === undefined ? undefined : page.title;
  const named = state === undefined ? title : `${title}, ${state}`;
  return h(
    "button",
    {
      key: frame.id,
      type: "button",
      class: "cf-step",
      style: rectStyle(frame.rect),
      "aria-label": fillText(texts.open_page, { title: named }),
      "data-step": frame.id,
      "data-page": step.page,
      onClick: onOpen,
    },
    [
      h("span", { class: "cf-step-text" }, [
        when &&
          h(
            "strong",
            { class: "cf-step-when" },
            fillText(texts.flow_if, { when }),
          ),
        h("span", [
          number !== undefined && h("strong", `${number}. `),
          step.text,
        ]),
      ]),
      page
        ? thumbnail(page, texts)
        : h("span", { class: "cf-frame-blank" }, texts.no_picture),
      cursorMarks(step.page, frame.rect.height, texts),
      count > 0 &&
        h("span", { class: "cf-count-badge cf-step-count" }, [
          icon("comment"),
          count,
        ]),
      h("span", { class: "cf-step-foot" }, [
        h("span", title),
        state !== undefined && h("span", fillText(texts.flow_state, { state })),
      ]),
    ],
  );
}

interface FlowCanvasProps extends CanvasProps {
  flow: CustomerFlow;
}

/** A Ctrl or ⌘ wheel over the flow's card zooms neither the canvas nor the browser's page; its rules still scroll. */
function holdZoomWheel(event: WheelEvent): void {
  if (event.ctrlKey || event.metaKey) event.preventDefault();
}

/** The flow's title, description and rules, in a card the fit keeps the steps clear of. */
function flowHead(
  { id, title, description, rules }: CustomerFlow,
  texts: CustomerTexts,
) {
  return h(
    "header",
    {
      class: "cf-flow-head",
      [CANVAS_COVER_ATTRIBUTE]: "corner",
      onWheel: holdZoomWheel,
    },
    [
      h("h2", title),
      description && h("p", description),
      rules &&
        h(
          "ul",
          rules.map((rule) => h("li", rule)),
        ),
      rules &&
        h("details", { key: id, class: "cf-flow-rules" }, [
          h("summary", texts.flow_rules),
          h(
            "ul",
            { tabindex: 0, "aria-label": texts.flow_rules },
            rules.map((rule) => h("li", rule)),
          ),
        ]),
    ],
  );
}

function flowArrows(arrows: ReturnType<typeof layoutFlow>["arrows"]) {
  return h("svg", { class: "cf-arrows", "aria-hidden": "true" }, [
    h(
      "defs",
      Object.entries(HEADS).map(([kind, id]) =>
        h(
          "marker",
          {
            key: id,
            id,
            class: `cf-arrow-head-${kind}`,
            viewBox: "0 0 10 10",
            refX: 9,
            refY: 5,
            markerWidth: 6,
            markerHeight: 6,
            orient: "auto",
          },
          h("path", { d: "M 0 0 L 10 5 L 0 10 z" }),
        ),
      ),
    ),
    arrows.map((arrow) =>
      h("path", {
        key: arrow.id,
        class: ["cf-arrow", arrow.isBranch && "cf-arrow-branch"],
        d: flowArrowPath(arrow.points),
        "marker-end": `url(#${arrow.isBranch ? HEADS.branch : HEADS.main})`,
      }),
    ),
  ]);
}

/**
 * The flow shown, laid out as the Studio's Flows tab lays it out, on its dot
 * grid, with the Studio's toolbar and minimap: its title, description and
 * rules in a card over the canvas's top left corner on a wide screen, above
 * the canvas on a narrow one, which a fit keeps the steps clear of. The tools
 * act on the steps as on the pages of All pages, and each step shows the pins
 * of the comments on its page and state.
 */
export const CustomerFlowCanvas = defineComponent(
  (props: FlowCanvasProps, { emit }: SetupContext<CanvasEvents>) => {
    const viewport = ref<HTMLElement>();
    provide(IMAGE_SCREEN, viewport);
    const heightOf = computed(() => heightIn(props.pages));
    const layout = computed(() =>
      layoutFlow(asLaidOut(props.flow), (step) => heightOf.value(step.page)),
    );
    const view = useDiagramCamera(
      viewport,
      () => flowBounds(layout.value.frames),
      { leastFitZoom: FLOW_OPEN_ZOOM },
    );
    const listeners = canvasListeners(view, props.tool, heightOf, (point) =>
      emit("pin", point),
    );
    useZoomKeys(view, () => true);
    watch(() => props.flow.id, view.start, { flush: "post" });
    return () => {
      const { tool, texts } = props;
      const pinsOn = pinsByPage(
        props.comments,
        props.currentComment,
        texts,
        (id) => emit("pick", id),
      );
      const { frames, arrows } = layout.value;
      return h(
        "section",
        { class: "cf-flow", "data-flow-shown": props.flow.id },
        [
          flowHead(props.flow, texts),
          canvasStage(
            {
              viewport,
              view,
              listeners,
              tool,
              canComment: props.canComment,
              texts,
              label: props.flow.title,
              frames,
              scales: {
                "--cf-flow-scale": String(
                  flowTextScale(view.camera.value.zoom),
                ),
              },
            },
            [
              flowArrows(arrows),
              frames.map((frame) =>
                stepFrame(frame, {
                  page: props.pages.get(frame.step.page),
                  count: props.counts.get(frame.step.page) ?? 0,
                  texts,
                  onOpen: () => emit("open", frame.step.page),
                }),
              ),
              frames.map(({ id, rect, step }) =>
                pinLayer(
                  id,
                  rect,
                  pinsOn(step.page, heightOf.value(step.page)),
                ),
              ),
            ],
          ),
        ],
      );
    };
  },
  {
    name: "CustomerFlowCanvas",
    props: { ...CANVAS_PROPS, flow: { type: Object, required: true } },
    emits: ["open", "pin", "pick"],
  },
);
