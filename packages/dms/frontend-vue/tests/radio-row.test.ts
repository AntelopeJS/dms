// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, ref, type App } from "vue";
import RadioRow from "../layers/dms-ui/app/components/radio-row/RadioRow.vue";
import { defined } from "./helpers/defined";

let app: App | undefined;

function mount(
  initial: string | undefined,
  disabledValue?: string,
  takesPick = true,
) {
  const model = ref(initial);
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({
      setup: () => () =>
        ["a", "b"].map((value) =>
          h(
            RadioRow,
            {
              key: value,
              modelValue: model.value,
              "onUpdate:modelValue": (next: string | number | undefined) => {
                if (takesPick) model.value = String(next);
              },
              name: "group",
              value,
              disabled: value === disabledValue,
            },
            {
              label: () => `Label ${value}`,
              description: () => `About ${value}`,
              leading: () => h("i"),
            },
          ),
        ),
    }),
  );
  app.mount(host);
  const inputs = () => [...host.querySelectorAll("input")];
  return {
    host,
    model,
    inputs,
    labels: () => [...host.querySelectorAll("label")],
  };
}

/** Waits for the tasks a click queued, then for the render they cause. */
async function settle() {
  await new Promise((resolve) => setTimeout(resolve));
  await nextTick();
}

beforeEach(() => {
  vi.stubGlobal("useDmsAppConfig", () => ({}));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("DmsRadioRow", () => {
  it("takes the pick and checks the picked native radio alone", async () => {
    const { model, inputs } = mount("a");
    defined(inputs()[1]).click();
    await settle();

    expect(model.value).toBe("b");
    expect(inputs().map((input) => input.checked)).toEqual([false, true]);
  });

  it("reads as picked on its native radio the moment the click returns, for a driver that checks it right after clicking", () => {
    const { inputs } = mount("a");
    defined(inputs()[1]).click();

    expect(inputs().map((input) => input.checked)).toEqual([false, true]);
  });

  it("reflects the checked state of the model on its input and its frame", () => {
    const { inputs, labels } = mount("b");

    expect(inputs().map((input) => input.checked)).toEqual([false, true]);
    expect(defined(labels()[1]).classList.contains("border-primary")).toBe(
      true,
    );
    expect(defined(labels()[0]).classList.contains("border-primary")).toBe(
      false,
    );
  });

  it("leaves its native radio unchecked when the parent refuses the pick", async () => {
    const { model, inputs } = mount("a", undefined, false);
    defined(inputs()[1]).click();
    await settle();

    expect(model.value).toBe("a");
    expect(inputs().map((input) => input.checked)).toEqual([true, false]);
  });

  it("wraps a transparent radio covering the row, which the keyboard reaches", () => {
    const { inputs, labels } = mount("a");
    const [input] = inputs();

    expect(defined(labels()[0]).contains(defined(input))).toBe(true);
    expect(defined(input).type).toBe("radio");
    expect(defined(input).classList.contains("sr-only")).toBe(false);
    expect(defined(input).classList.contains("inset-0")).toBe(true);
    expect(defined(input).tabIndex).toBe(0);
  });

  it("shares one name between rows of a group", () => {
    expect(
      mount("a")
        .inputs()
        .map((input) => input.name),
    ).toEqual(["group", "group"]);
  });

  it("takes no pick when disabled", async () => {
    const { model, inputs } = mount("a", "b");
    defined(inputs()[1]).click();
    await settle();

    expect(defined(inputs()[1]).disabled).toBe(true);
    expect(model.value).toBe("a");
  });

  it("fills the label and description slots", () => {
    const { host } = mount("a");

    expect(host.textContent).toContain("Label a");
    expect(host.textContent).toContain("About b");
  });

  it("lets a caller's class replace the root class it conflicts with", () => {
    const host = document.createElement("div");
    app = createApp(
      defineComponent({
        setup: () => () =>
          h(
            RadioRow,
            { value: "a", class: "gap-1.5 rounded-md" },
            {
              label: () => "Label",
            },
          ),
      }),
    );
    app.mount(host);
    const label = defined(host.querySelector("label"));

    expect(label.classList.contains("gap-1.5")).toBe(true);
    expect(label.classList.contains("gap-3")).toBe(false);
    expect(label.classList.contains("rounded-md")).toBe(true);
    expect(label.classList.contains("rounded-lg")).toBe(false);
  });

  it("carries the static radioRow atom marker on the label and the input", () => {
    const { inputs, labels } = mount("a");

    expect(defined(labels()[0]).getAttribute("data-dms-atom")).toBe("radioRow");
    expect(defined(inputs()[0]).getAttribute("data-dms-atom")).toBe("radioRow");
  });
});

describe("DmsRadioRow slot content", () => {
  it("leaves a button in a slot clickable without changing the pick, while the row's text and radio role still pick", async () => {
    const model = ref<string | undefined>("a");
    const onButton = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    app = createApp(
      defineComponent({
        setup: () => () =>
          ["a", "b"].map((value) =>
            h(
              RadioRow,
              {
                key: value,
                modelValue: model.value,
                "onUpdate:modelValue": (next: string | number | undefined) => {
                  model.value = String(next);
                },
                name: "group",
                value,
              },
              {
                media: () =>
                  h(
                    "button",
                    { type: "button", onClick: onButton },
                    `Media ${value}`,
                  ),
                leading: () =>
                  h(
                    "button",
                    { type: "button", onClick: onButton },
                    `Lead ${value}`,
                  ),
                label: () => `Label ${value}`,
              },
            ),
          ),
      }),
    );
    app.mount(host);
    const inputs = () => [...host.querySelectorAll("input")];
    const buttons = [...host.querySelectorAll("button")];

    for (const button of buttons.filter((_, index) => index >= 2)) {
      button.click();
    }
    await settle();
    expect(onButton).toHaveBeenCalledTimes(2);
    expect(model.value).toBe("a");
    expect(inputs().map((input) => input.checked)).toEqual([true, false]);

    const text = defined(
      [...host.querySelectorAll("div")].find(
        (node) => node.textContent === "Label b" && node.children.length === 0,
      ),
    );
    text.click();
    await settle();
    expect(model.value).toBe("b");
  });

  it("keeps slot content positioned above the transparent radio", () => {
    const host = document.createElement("div");
    app = createApp(
      defineComponent({
        setup: () => () =>
          h(
            RadioRow,
            { value: "a" },
            { media: () => h("button", "Open"), label: () => "Label" },
          ),
      }),
    );
    app.mount(host);
    const input = defined(host.querySelector("input"));
    const regions = [...host.querySelectorAll("label > div")];

    expect(input.classList.contains("absolute")).toBe(true);
    expect(regions).toHaveLength(2);
    expect(
      regions.every((region) => region.classList.contains("relative")),
    ).toBe(true);
  });
});
