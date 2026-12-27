// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  type App,
  type VNode,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DmsRecordCard from "../layers/dms-ui/app/components/record-card/RecordCard.vue";
import { defined } from "./helpers/defined";

let app: App | undefined;

function mount(render: () => VNode) {
  app = createApp(defineComponent({ setup: () => render }));
  app.component(
    "UButton",
    defineComponent({
      props: { label: String },
      emits: ["click"],
      setup:
        (props, { emit }) =>
        () =>
          h("button", { onClick: () => emit("click") }, props.label),
    }),
  );
  app.component(
    "DmsStatusPill",
    defineComponent({
      props: { label: String },
      setup: (props) => () => h("span", { "data-badge": "" }, props.label),
    }),
  );
  app.component("UIcon", defineComponent({ render: () => h("i") }));
  const container = document.createElement("div");
  app.mount(container);
  return container;
}

beforeEach(() => {
  vi.stubGlobal("computed", computed);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

describe("DmsRecordCard", () => {
  it("draws the record and opens it, its buttons acting without opening it", async () => {
    const onOpen = vi.fn();
    const onEdit = vi.fn();
    const container = mount(() =>
      h(DmsRecordCard, {
        title: "Saved views",
        subtitle: "@antelopejs/dms",
        badge: { label: "Tables" },
        tags: ["Tables"],
        meta: "42 votes",
        actions: [{ label: "Edit", onClick: onEdit }],
        interactive: true,
        onOpen,
      }),
    );
    const text = container.textContent ?? "";
    expect(text).toContain("Saved views");
    expect(text).toContain("@antelopejs/dms");
    expect(text).toContain("42 votes");
    expect(container.querySelector("article")?.getAttribute("tabindex")).toBe(
      "0",
    );

    defined(container.querySelector("button")).click();
    await nextTick();
    expect(onOpen).not.toHaveBeenCalled();
    defined(container.querySelector("article")).click();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("lets a switch in the aside slot act without opening the record, and still opens it from the badge (fails when the slot's clicks reach the card, or the badge's do not)", () => {
    const onOpen = vi.fn();
    const onSwitch = vi.fn();
    const withSwitch = mount(() =>
      h(
        DmsRecordCard,
        { title: "Saved views", interactive: true, onOpen },
        { aside: () => h("button", { role: "switch", onClick: onSwitch }) },
      ),
    );
    defined(withSwitch.querySelector("button")).click();
    expect(onSwitch).toHaveBeenCalledOnce();
    expect(onOpen).not.toHaveBeenCalled();
    app?.unmount();

    const withBadge = mount(() =>
      h(DmsRecordCard, {
        title: "Saved views",
        badge: { label: "Tables" },
        interactive: true,
        onOpen,
      }),
    );
    defined(withBadge.querySelector<HTMLElement>("[data-badge]")).click();
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("draws a custom card rooted on it that the table view hands its row actions object", () => {
    const ProjectCard = defineComponent({
      props: { row: { type: Object, required: true } },
      setup: (props) => () =>
        h(DmsRecordCard, { title: String(props.row.slug) }),
    });
    const container = mount(() =>
      h(ProjectCard, {
        row: { slug: "acme" },
        actions: { canAdd: true, add: () => undefined },
      }),
    );
    expect(container.textContent).toContain("acme");
    expect(container.querySelector("button")).toBeNull();
  });
});
