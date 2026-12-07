// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, type App } from "vue";
import CellEditor, {
  type CellEditorProps,
} from "../layers/dms-ui/app/entries/components/cell-editing/CellEditor";
import type { CellEditorSpec } from "../layers/dms-ui/app/entries/composables/cell-editing/cellEditor";

const TYPED: CellEditorSpec = { commit: "type" };
const PICKED: CellEditorSpec = { commit: "pick" };
const POPPER = "data-reka-popper-content-wrapper";

/** A DMS input stand-in: a text input emitting what is typed. */
const TextInput = defineComponent({
  props: { modelValue: { type: [String, Number], default: "" } },
  emits: ["update:modelValue"],
  setup(props, { emit }) {
    return () =>
      h("input", {
        value: props.modelValue,
        onInput: (event: Event) =>
          event.target instanceof HTMLInputElement &&
          emit("update:modelValue", event.target.value),
      });
  },
});

/** A UFormField stand-in: its label and its control. */
const FormField = defineComponent({
  props: { label: { type: String, default: "" } },
  setup(props, { slots }) {
    return () => h("div", [h("label", props.label), slots.default?.()]);
  },
});

let app: App | undefined;
let container: HTMLElement | undefined;

function mountEditor(
  props: Partial<CellEditorProps> & { editor: CellEditorSpec },
) {
  const events = {
    commit: vi.fn(),
    cancel: vi.fn(),
    update: vi.fn(),
  };
  container = document.createElement("div");
  document.body.append(container);
  app = createApp({
    render: () =>
      h(CellEditor, {
        field: {
          id: "price",
          type: "number",
          component: { componentName: "dms-input-number" },
        },
        modelValue: "649",
        label: "Price of Oak standing desk",
        ...props,
        onCommit: events.commit,
        onCancel: events.cancel,
        "onUpdate:modelValue": events.update,
      }),
  });
  app.component("UFormField", FormField);
  app.mount(container);
  const input = container.querySelector("input");
  if (!input) throw new Error("The editor drew no input");
  return { input, events };
}

const key = (target: Element, name: string) => {
  const event = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.stubGlobal("resolveDmsComponent", () => TextInput);
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
});

afterEach(() => {
  app?.unmount();
  container?.remove();
  vi.unstubAllGlobals();
});

describe("CellEditor", () => {
  it("cancels on Escape and saves nothing", async () => {
    const { input, events } = mountEditor({ editor: TYPED });
    key(input, "Escape");
    input.blur();
    await settle();
    expect(events.cancel).toHaveBeenCalledOnce();
    expect(events.commit).not.toHaveBeenCalled();
  });

  it("saves a typed value on Enter and sends the keyboard to enterMove", () => {
    const stays = mountEditor({ editor: TYPED });
    key(stays.input, "Enter");
    expect(stays.events.commit.mock.calls).toEqual([["stay"]]);
    app?.unmount();
    const moves = mountEditor({ editor: TYPED, enterMove: "down" });
    key(moves.input, "Enter");
    expect(moves.events.commit.mock.calls).toEqual([["down"]]);
  });

  it("saves on ArrowUp and ArrowDown before the input steps its value", () => {
    const { input, events } = mountEditor({ editor: TYPED });
    const seenByInput = vi.fn();
    input.addEventListener("keydown", seenByInput);
    const up = key(input, "ArrowUp");
    expect(up.defaultPrevented).toBe(true);
    expect(seenByInput).not.toHaveBeenCalled();
    expect(events.commit.mock.calls).toEqual([["up"]]);
  });

  it("leaves the arrows to a picker's list", () => {
    const { input, events } = mountEditor({ editor: PICKED });
    const down = key(input, "ArrowDown");
    expect(down.defaultPrevented).toBe(false);
    expect(events.commit).not.toHaveBeenCalled();
  });

  it("saves a pick at once, after the value it picked", () => {
    const { input, events } = mountEditor({ editor: PICKED });
    input.value = "189";
    input.dispatchEvent(new Event("input"));
    expect(events.update.mock.calls).toEqual([["189"]]);
    expect(events.commit.mock.calls).toEqual([["stay"]]);
    expect(events.update.mock.invocationCallOrder[0]).toBeLessThan(
      events.commit.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("saves once with the move leave when the focus leaves the cell, not when it enters a picker", async () => {
    const { input, events } = mountEditor({ editor: TYPED, open: true });
    const popper = document.createElement("div");
    popper.setAttribute(POPPER, "");
    const option = document.createElement("button");
    popper.append(option);
    document.body.append(popper);
    input.focus();
    option.focus();
    await settle();
    expect(events.commit).not.toHaveBeenCalled();
    input.focus();
    input.blur();
    await settle();
    expect(events.commit.mock.calls).toEqual([["leave"]]);
    popper.remove();
  });

  it("does not save twice when Enter blurs the input", async () => {
    const { input, events } = mountEditor({ editor: TYPED, open: true });
    input.focus();
    key(input, "Enter");
    await settle();
    expect(events.commit.mock.calls).toEqual([["stay"]]);
  });

  it("focuses its input when mounted open", async () => {
    const { input } = mountEditor({ editor: TYPED, open: true });
    await nextTick();
    await settle();
    expect(document.activeElement).toBe(input);
  });
});
