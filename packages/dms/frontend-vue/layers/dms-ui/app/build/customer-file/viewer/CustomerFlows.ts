import { computed, defineComponent, h, type SetupContext } from "vue";
import { flowGroups } from "../../utils/mockupFlows";
import type { CustomerFlow } from "../customerFile";
import {
  CANVAS_PROPS,
  type CanvasEvents,
  type CanvasProps,
} from "./CustomerDiagram";
import { asLaidOut, CustomerFlowCanvas } from "./CustomerFlowCanvas";
import type { PagePoint } from "./pagePoint";

interface FlowsProps extends CanvasProps {
  /** The flows of the space shown. */
  flows: readonly CustomerFlow[];
  /** The id of the flow shown. */
  current: string | undefined;
}

interface FlowsEvents extends Omit<CanvasEvents, "pick"> {
  pick: (flow: string) => void;
  pickComment: (comment: string) => void;
}

/** How many comments the steps of `flow` show, each page or state once. */
function countOf(flow: CustomerFlow, counts: ReadonlyMap<string, number>) {
  const pages = new Set(
    [flow.steps, ...(flow.branches ?? []).map(({ steps }) => steps)].flatMap(
      (steps) => steps.map((step) => step.page),
    ),
  );
  return [...pages].reduce((sum, page) => sum + (counts.get(page) ?? 0), 0);
}

function flowList(props: FlowsProps, emit: SetupContext<FlowsEvents>["emit"]) {
  const groups = flowGroups(props.flows.map(asLaidOut));
  const byId = new Map(props.flows.map((flow) => [flow.id, flow]));
  const entry = (flow: CustomerFlow) => {
    const count = countOf(flow, props.counts);
    return h("li", { key: flow.id }, [
      h(
        "button",
        {
          type: "button",
          class: "cf-flow-entry",
          "aria-current": flow.id === props.current ? "true" : undefined,
          "data-flow": flow.id,
          onClick: () => emit("pick", flow.id),
        },
        [
          h("span", flow.title),
          count > 0 && h("span", { class: "cf-count-badge" }, count),
        ],
      ),
    ]);
  };
  return [
    h(
      "nav",
      { class: "cf-flow-list", "aria-label": props.texts.tab_flows },
      groups.map(({ role, chapters }) =>
        h("section", { key: role }, [
          h("h2", role),
          chapters.map(({ title, flows }) =>
            h("div", { key: title }, [
              h("h3", title),
              h(
                "ul",
                flows.flatMap(({ id }) => {
                  const flow = byId.get(id);
                  return flow ? [entry(flow)] : [];
                }),
              ),
            ]),
          ),
        ]),
      ),
    ),
    h("label", { class: "cf-flow-pick" }, [
      h("span", props.texts.flow_choose),
      h(
        "select",
        {
          value: props.current,
          onChange: ({ target }: Event) => {
            if (target instanceof HTMLSelectElement) emit("pick", target.value);
          },
        },
        groups.map(({ role, chapters }) =>
          h(
            "optgroup",
            { key: role, label: role },
            chapters.flatMap(({ flows }) =>
              flows.map(({ id, title }) =>
                h("option", { key: id, value: id }, title),
              ),
            ),
          ),
        ),
      ),
    ]),
  ];
}

/**
 * The Flows tab: the flows of the space shown by role and chapter, as a list
 * on a wide screen and a menu on a narrow one, and the flow picked with its
 * steps. A click on a step opens its page in the state it shows, to comment
 * on it, or with the Comment tool places a comment at that point of it: a
 * comment made either way is the same as one made from All pages.
 */
export const CustomerFlows = defineComponent(
  (props: FlowsProps, { emit }: SetupContext<FlowsEvents>) => {
    const shown = computed(
      () =>
        props.flows.find((flow) => flow.id === props.current) ?? props.flows[0],
    );
    return () =>
      h("div", { class: "cf-flows" }, [
        flowList({ ...props, current: shown.value?.id }, emit),
        shown.value
          ? h(CustomerFlowCanvas, {
              flow: shown.value,
              pages: props.pages,
              counts: props.counts,
              comments: props.comments,
              currentComment: props.currentComment,
              tool: props.tool,
              canComment: props.canComment,
              texts: props.texts,
              onOpen: (page: string) => emit("open", page),
              onPin: (point: PagePoint) => emit("pin", point),
              onPick: (comment: string) => emit("pickComment", comment),
            })
          : h("p", { class: "cf-empty" }, props.texts.flow_empty),
      ]);
  },
  {
    name: "CustomerFlows",
    props: {
      ...CANVAS_PROPS,
      flows: { type: Array, required: true },
      current: String,
    },
    emits: ["pick", "open", "pin", "pickComment"],
  },
);
