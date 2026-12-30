// @vitest-environment jsdom
import * as vue from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Select from "@nuxt/ui/components/Select.vue";
import Icon from "@nuxt/ui/components/Icon.vue";
import InputSelect from "../layers/dms-ui/app/components/form/components/InputSelect.vue";

let app: vue.App | undefined;

beforeEach(() => {
  for (const [name, value] of Object.entries(vue)) vi.stubGlobal(name, value);
});

afterEach(() => {
  app?.unmount();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const BY_NAME = [
  { value: "a", name: "Alpha" },
  { value: "b", name: "Beta" },
];

it.each<{
  items: string;
  props: { items: unknown[]; labelKey?: string; modelValue: string };
  menu: string[];
  field: string;
}>([
  {
    items: "strings",
    props: { items: ["Alpha", "Beta"], modelValue: "Beta" },
    menu: ["Alpha", "Beta"],
    field: "Beta",
  },
  {
    items: "grouped strings",
    props: { items: [["Alpha"], ["Beta"]], modelValue: "Beta" },
    menu: ["Alpha", "Beta"],
    field: "Beta",
  },
  {
    items: "objects with labelKey",
    props: { items: BY_NAME, labelKey: "name", modelValue: "b" },
    menu: ["Alpha", "Beta"],
    field: "Beta",
  },
  {
    items: "coloured objects with labelKey",
    props: {
      items: BY_NAME.map((item) => ({ ...item, textColor: "error" })),
      labelKey: "name",
      modelValue: "b",
    },
    menu: ["Alpha", "Beta"],
    field: "Beta",
  },
])("labels $items", async ({ props, menu, field }) => {
  const input: vue.Component = InputSelect;
  app = vue.createApp(() =>
    vue.h(input, { ...props, open: true, portal: false }),
  );
  app.component("USelect", Select).component("UIcon", Icon);
  const host = document.body.appendChild(document.createElement("div"));
  app.mount(host);
  await vue.nextTick();
  await vue.nextTick();
  expect(
    [...host.querySelectorAll('[data-slot="item"]')].map((item) =>
      item.textContent?.trim(),
    ),
  ).toEqual(menu);
  expect(host.querySelector('[data-slot="value"]')?.textContent?.trim()).toBe(
    field,
  );
});
