import { computed, defineComponent, h, type SetupContext } from "vue";
import { flowGroups } from "../../utils/mockupFlows";
import type { CustomerFlow, CustomerPage } from "../customerFile";
import type { CustomerTexts } from "../customerTexts";
import { asLaidOut, CustomerFlowCanvas } from "./CustomerFlowCanvas";

interface FlowsProps {
  /** The flows of the space shown. */
  flows: readonly CustomerFlow[];
  /** The id of the flow shown. */
  current: string | undefined;
  /** Every page and state of the file, by id, in the version shown. */
  pages: ReadonlyMap<string, CustomerPage>;
  /** How many comments each page or state has, by its id. */
  counts: ReadonlyMap<string, number>;
  texts: CustomerTexts;
}

interface FlowsEvents {
  pick: (flow: string) => void;
  open: (page: string) => void;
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
 * on it: a comment there is the same as one made from All pages.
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
              texts: props.texts,
              onOpen: (page: string) => emit("open", page),
            })
          : h("p", { class: "cf-empty" }, props.texts.flow_empty),
      ]);
  },
  {
    name: "CustomerFlows",
    props: {
      flows: { type: Array, required: true },
      current: String,
      pages: { type: Map, required: true },
      counts: { type: Map, required: true },
      texts: { type: Object, required: true },
    },
    emits: ["pick", "open"],
  },
);
