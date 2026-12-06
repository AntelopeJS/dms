// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { defineComponent, h, type App } from "vue";
import type { FormFieldOrGroup } from "../layers/dms-ui/app/composables/form/types/field";
import { host, mountForm } from "./helpers/form-runtime";

it("keeps a disabled boolean card's title and switch (fails if it reads as a bare Yes)", async () => {
  const Card = defineComponent({
    props: {
      modelValue: { type: null },
      disabled: { type: null },
      label: { type: null },
    },
    setup: (props) => () =>
      h("label", [
        props.label,
        h("input", {
          type: "checkbox",
          checked: props.modelValue === true,
          disabled: props.disabled,
        }),
      ]),
  });
  vi.stubGlobal("resolveDmsComponent", () => Card);
  const fields: FormFieldOrGroup[] = [
    {
      id: "platform_enabled",
      type: "boolean",
      disabled: true,
      defaultValue: true,
      component: {
        componentName: "dms-boolean-card",
        options: { label: "Let agents act on the platform" },
      },
    },
  ];
  const display = (app: App) => {
    app.component(
      "DmsDisplayValue",
      defineComponent({ setup: () => () => h("span", "Yes") }),
    );
  };
  await mountForm({ fields }, undefined, display);
  const input = host.querySelector("input");
  expect(input?.disabled).toBe(true);
  expect(input?.checked).toBe(true);
  expect(host.textContent).toContain("Let agents act on the platform");
  expect(host.textContent).not.toContain("Yes");
});
