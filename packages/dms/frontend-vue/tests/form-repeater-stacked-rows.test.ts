// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import * as Vue from "vue";
import { useFormField } from "@nuxt/ui/composables/useFormField";
import { registerDmsComponent } from "#dms/frontend-module";
import Repeater from "../layers/dms-ui/app/components/form/components/InputRepeater.vue";
import { markInternalComponent } from "../layers/dms-ui/app/entries/utils/pageComponents";

const CellInput: Vue.FunctionalComponent = (_, { attrs }) =>
  Vue.h("input", attrs);
registerDmsComponent("RepeaterStackedCellInput", CellInput);

const InternalCell: Vue.FunctionalComponent = () =>
  Vue.h("output", { class: "internal" });
registerDmsComponent("RepeaterInternalCell", InternalCell);
markInternalComponent("RepeaterInternalCell", InternalCell);

let app: Vue.App | undefined;

afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

it("hides the column heads and labels each field once stacked", async () => {
  for (const [name, value] of Object.entries(Vue)) vi.stubGlobal(name, value);
  vi.stubGlobal("useFormField", useFormField);
  vi.stubGlobal("useI18n", () => ({ t: String }));
  const host = document.createElement("div");
  app = Vue.createApp({
    render: () =>
      Vue.h(Repeater, {
        columns: ["Product", "Quantity", "Optional"].map((label) => ({
          id: label.toLowerCase(),
          label,
          component: { componentName: "RepeaterStackedCellInput" },
        })),
        modelValue: [
          { product: "Panel", quantity: 251 },
          { product: "Inverter", quantity: 2 },
        ],
      }),
  });
  app.mount(host);
  await Vue.nextTick();
  expect(host.querySelector("[aria-hidden=true]")?.textContent).toContain(
    "Product",
  );
  expect(host.querySelectorAll("input")).toHaveLength(6);
  expect(
    [...host.querySelectorAll("input")].map((input) =>
      input.getAttribute("aria-label"),
    ),
  ).toEqual([
    "Product",
    "Quantity",
    "Optional",
    "Product",
    "Quantity",
    "Optional",
  ]);
  for (const label of ["Product", "Quantity", "Optional"]) {
    expect(
      [...host.querySelectorAll("span")].filter(
        (span) => span.textContent?.trim() === label,
      ),
    ).toHaveLength(3);
  }
});

it("draws an issue in place of an internal component a column names (fails when a cell draws any registered component)", async () => {
  for (const [name, value] of Object.entries(Vue)) vi.stubGlobal(name, value);
  vi.stubGlobal("useFormField", useFormField);
  vi.stubGlobal("useI18n", () => ({ t: String }));
  const host = document.createElement("div");
  app = Vue.createApp({
    render: () =>
      Vue.h(Repeater, {
        columns: [
          {
            id: "product",
            label: "Product",
            component: { componentName: "RepeaterInternalCell" },
          },
        ],
        modelValue: [{ product: "Panel" }],
      }),
  });
  app.component("UAlert", {
    props: { title: String },
    setup:
      (props: { title?: string }) =>
      () =>
        Vue.h("p", { "data-dms-preview-issue": "" }, props.title),
  });
  app.mount(host);
  await Vue.nextTick();
  expect(host.querySelector(".internal")).toBeNull();
  expect(host.querySelector("[data-dms-preview-issue]")?.textContent).toBe(
    "dms.block_preview.unknown_component",
  );
});
