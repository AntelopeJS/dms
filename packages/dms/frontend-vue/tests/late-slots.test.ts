// @vitest-environment jsdom
/**
 * A slot its parent adds after the first render is drawn. Vue draws a
 * component again when its slots change, but nothing tells a computed that
 * read them.
 *
 * @packageDocumentation
 */
import { createApp, h, nextTick, ref, type App, type Component } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import FieldRow from "../layers/dms-ui/app/components/field-row/FieldRow.vue";
import FlowCanvas from "../layers/dms-ui/app/components/flow-canvas/FlowCanvas.vue";
import ListRow from "../layers/dms-ui/app/components/list-row/ListRow.vue";
import RecordCard from "../layers/dms-ui/app/components/record-card/RecordCard.vue";
import { stubBlockRuntime } from "./helpers/block-runtime";

let app: App | undefined;
let host: HTMLElement;

beforeEach(async () => {
  await stubBlockRuntime(vi.fn());
  vi.stubGlobal("useI18n", () => ({ t: String }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  host = document.body.appendChild(document.createElement("div"));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.unstubAllGlobals();
});

async function drawLater(
  component: Component,
  props: Parameters<typeof createApp>[1],
  slot: string,
) {
  const isGiven = ref(false);
  app = createApp({
    render: () =>
      h(
        component,
        props,
        isGiven.value ? { [slot]: () => h("b", { id: "late" }) } : {},
      ),
  });
  app.config.globalProperties.$t = String;
  app.mount(host);
  await nextTick();
  isGiven.value = true;
  await nextTick();
  return host.querySelector("#late");
}

const CANVAS = { controls: false, minimap: false, grid: false };

it.each<[string, Component, Parameters<typeof createApp>[1], string]>([
  ["a list row", ListRow, { title: "api" }, "description"],
  ["a list row", ListRow, { title: "api" }, "meta"],
  ["a list row", ListRow, { title: "api" }, "trailing"],
  ["a field row", FieldRow, {}, "label"],
  ["a field row", FieldRow, {}, "details"],
  ["a record card", RecordCard, { title: "api" }, "actions"],
  ["a flow canvas", FlowCanvas, CANVAS, "top-left"],
  ["a flow canvas", FlowCanvas, CANVAS, "zoom-pane"],
])("draws in %s the slot added later (%#)", async (_, component, props, slot) =>
  expect(await drawLater(component, props, slot)).not.toBeNull(),
);

it("gives the control of a field row its own column once a label comes", async () => {
  await drawLater(FieldRow, { layout: "form" }, "label");
  expect(host.querySelector(".col-span-full")).toBeNull();
});
