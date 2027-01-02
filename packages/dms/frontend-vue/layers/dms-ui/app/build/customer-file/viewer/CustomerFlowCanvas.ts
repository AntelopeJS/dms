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
import { framesBounds, OVERVIEW_MIN_HEIGHT } from "../../utils/mockupOverview";
import {
  type FlowFrame,
  flowArrowPath,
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
import { zoomControls } from "./controls";
import { cursorMarks } from "./cursors";
import { thumbnail } from "./CustomerPageStates";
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

interface FlowCanvasProps {
  flow: CustomerFlow;
  /** Every page and state of the file, by id, in the version shown. */
  pages: ReadonlyMap<string, CustomerPage>;
  /** How many comments each page or state has, by its id. */
  counts: ReadonlyMap<string, number>;
  texts: CustomerTexts;
}

/** The flow shown: its title, description and rules over its steps, laid out as the Studio's Flows tab lays them out. */
export const CustomerFlowCanvas = defineComponent(
  (
    props: FlowCanvasProps,
    { emit }: SetupContext<{ open: (page: string) => void }>,
  ) => {
    const viewport = ref<HTMLElement>();
    provide(IMAGE_SCREEN, viewport);
    const layout = computed(() =>
      layoutFlow(
        asLaidOut(props.flow),
        (step) =>
          props.pages.get(step.page)?.picture?.height ?? OVERVIEW_MIN_HEIGHT,
      ),
    );
    const { camera, isDragging, fit, reset, step, listeners } =
      useDiagramCamera(viewport, () => framesBounds(layout.value.frames), {
        leastFitZoom: FLOW_OPEN_ZOOM,
      });
    watch(() => props.flow.id, reset, { flush: "post" });
    return () => {
      const { zoom, x, y } = camera.value;
      const { rules } = props.flow;
      return h(
        "section",
        { class: "cf-flow", "data-flow-shown": props.flow.id },
        [
          h("header", { class: "cf-flow-head" }, [
            h("h2", props.flow.title),
            props.flow.description && h("p", props.flow.description),
            rules &&
              h(
                "ul",
                rules.map((rule) => h("li", rule)),
              ),
            rules &&
              h("details", { key: props.flow.id, class: "cf-flow-rules" }, [
                h("summary", props.texts.flow_rules),
                h(
                  "ul",
                  { tabindex: 0, "aria-label": props.texts.flow_rules },
                  rules.map((rule) => h("li", rule)),
                ),
              ]),
          ]),
          h("div", { class: "cf-stage" }, [
            h(
              "div",
              {
                ref: viewport,
                class: ["cf-diagram", isDragging.value && "cf-diagram-dragged"],
                role: "group",
                "aria-label": props.flow.title,
                ...listeners,
              },
              h(
                "div",
                {
                  class: "cf-world",
                  style: {
                    transform: `translate(${x}px, ${y}px) scale(${zoom})`,
                    "--cf-line": `${1 / zoom}px`,
                    "--cf-flow-scale": String(flowTextScale(zoom)),
                    "--cf-badge-scale": String(1 / zoom),
                  },
                },
                [
                  h("svg", { class: "cf-arrows", "aria-hidden": "true" }, [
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
                    layout.value.arrows.map((arrow) =>
                      h("path", {
                        key: arrow.id,
                        class: [
                          "cf-arrow",
                          arrow.isBranch && "cf-arrow-branch",
                        ],
                        d: flowArrowPath(arrow.points),
                        "marker-end": `url(#${arrow.isBranch ? HEADS.branch : HEADS.main})`,
                      }),
                    ),
                  ]),
                  layout.value.frames.map((frame) =>
                    stepFrame(frame, {
                      page: props.pages.get(frame.step.page),
                      count: props.counts.get(frame.step.page) ?? 0,
                      texts: props.texts,
                      onOpen: () => emit("open", frame.step.page),
                    }),
                  ),
                ],
              ),
            ),
            zoomControls({ zoom, texts: props.texts, step, fit }),
          ]),
        ],
      );
    };
  },
  {
    name: "CustomerFlowCanvas",
    props: {
      flow: { type: Object, required: true },
      pages: { type: Map, required: true },
      counts: { type: Map, required: true },
      texts: { type: Object, required: true },
    },
    emits: ["open"],
  },
);
