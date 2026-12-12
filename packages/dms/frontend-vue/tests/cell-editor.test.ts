// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  provide,
  shallowReactive,
  ref,
  type App,
  type Component,
} from "vue";
import { formFieldInjectionKey } from "@nuxt/ui/composables/useFormField";
import CellEditor, {
  type CellEditorProps,
} from "../layers/dms-ui/app/entries/components/cell-editing/CellEditor";
import type { CellEditorSpec } from "../layers/dms-ui/app/entries/composables/cell-editing/cellEditor";
import { useControlError } from "../layers/dms-ui/app/composables/form/useControlError";

const TYPED: CellEditorSpec = { commit: "type" };
const PICKED: CellEditorSpec = { commit: "pick" };
const POPPER = "data-reka-popper-content-wrapper";

const textOf = (event: Event): string =>
  event.target instanceof HTMLInputElement ? event.target.value : "";

/** A DMS input stand-in: a text input emitting each keystroke. */
const TextInput = defineComponent({
  props: { modelValue: { type: [String, Number], default: "" } },
  emits: ["update:modelValue"],
  setup(props, { emit }) {
    return () =>
      h("input", {
        value: props.modelValue,
        onInput: (event: Event) => emit("update:modelValue", textOf(event)),
      });
  },
});

/** Like reka's NumberField: typed text is applied on blur or Enter only. */
const BufferedInput = defineComponent({
  props: { modelValue: { type: [String, Number], default: "" } },
  emits: ["update:modelValue"],
  setup(props, { emit }) {
    const text = ref(String(props.modelValue));
    const apply = () => {
      if (text.value !== String(props.modelValue))
        emit("update:modelValue", text.value);
    };
    return () =>
      h("input", {
        value: text.value,
        onInput: (event: Event) => {
          text.value = textOf(event);
        },
        onBlur: apply,
        onKeydown: (event: KeyboardEvent) => {
          if (event.key === "Enter") apply();
        },
      });
  },
});

/**
 * Like reka's NumberField in Chrome: the browser blurs the focused input it
 * removes, and the blur applies the typed text.
 */
const RemovalBlurInput = defineComponent({
  props: { modelValue: { type: [String, Number], default: "" } },
  emits: ["update:modelValue"],
  setup(props, { emit }) {
    const text = ref(String(props.modelValue));
    const apply = () => {
      if (text.value !== String(props.modelValue))
        emit("update:modelValue", text.value);
    };
    onBeforeUnmount(apply);
    return () =>
      h("input", {
        value: text.value,
        onInput: (event: Event) => {
          text.value = textOf(event);
        },
        onBlur: apply,
      });
  },
});

/** Like InputTime: unreadable text reports an error and emits `null`. */
const DurationInput = defineComponent({
  props: { modelValue: { type: [String, Number], default: "" } },
  emits: ["update:modelValue"],
  setup(_props, { emit }) {
    const { report } = useControlError();
    const text = ref("");
    return () =>
      h("input", {
        value: text.value,
        onInput: (event: Event) => {
          text.value = textOf(event);
        },
        onBlur: () => {
          const minutes = Number(text.value);
          report(Number.isNaN(minutes) ? "Unreadable" : undefined);
          emit("update:modelValue", Number.isNaN(minutes) ? null : minutes);
        },
      });
  },
});

/** A picker whose current option, picked again, emits an empty value. */
const ClearingPicker = defineComponent({
  emits: ["update:modelValue"],
  setup(_props, { emit }) {
    return () =>
      h("button", { onClick: () => emit("update:modelValue", undefined) });
  },
});

/** Like InputColor: a swatch button before the text input. */
const SwatchInput = defineComponent({
  setup() {
    return () => h("div", [h("button", "Swatch"), h("input")]);
  },
});

/** A UFormField stand-in: its label, its control, and its field's name. */
const FormField = defineComponent({
  props: {
    label: { type: String, default: "" },
    name: { type: String, default: "" },
  },
  setup(props, { slots }) {
    provide(
      formFieldInjectionKey,
      computed(() => ({ name: props.name, ariaId: props.name })),
    );
    return () => h("div", [h("label", props.label), slots.default?.()]);
  },
});

let app: App | undefined;
let container: HTMLElement | undefined;
let drawnInput: Component = TextInput;

/**
 * Resolves once the clock read past `since`. Vue drops an event created in the
 * millisecond its listener was attached, and no user presses a key that soon.
 */
const untilClockPasses = async (since: number) => {
  while (Date.now() <= since)
    await new Promise((resolve) => setTimeout(resolve, 1));
};

/** Resolves once the editor mounted open holds the keyboard, as a user sees. */
const untilFocused = (input: () => HTMLInputElement) =>
  vi.waitFor(() => expect(document.activeElement).toBe(input()));

/** Mounts the editor and resolves once its listeners accept events. */
async function mountEditor(
  initial: Partial<CellEditorProps> & { editor: CellEditorSpec },
) {
  const events = { commit: vi.fn(), cancel: vi.fn(), update: vi.fn() };
  const props = shallowReactive<CellEditorProps>({
    field: {
      id: "price",
      type: "number",
      component: { componentName: "dms-input-number" },
    },
    modelValue: "649",
    label: "Price of Oak standing desk",
    ...initial,
  });
  container = document.createElement("div");
  document.body.append(container);
  app = createApp({
    render: () =>
      h(CellEditor, {
        field: props.field,
        editor: props.editor,
        modelValue: props.modelValue,
        label: props.label,
        open: props.open,
        invalid: props.invalid,
        enterMove: props.enterMove,
        onCommit: events.commit,
        onCancel: events.cancel,
        "onUpdate:modelValue": events.update,
      }),
  });
  app.component("UFormField", FormField);
  app.mount(container);
  const mountedAt = Date.now();
  const root = container;
  const input = () => {
    const element = root.querySelector("input");
    if (!element) throw new Error("The editor drew no input");
    return element;
  };
  await untilClockPasses(mountedAt);
  return { input, events, props };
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

const type = (input: HTMLInputElement, text: string) => {
  input.value = text;
  input.dispatchEvent(new Event("input"));
};

const settle = async () => {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
};

/** A focusable element outside the editor, where the user went next. */
const elsewhere = () => {
  const button = document.createElement("button");
  document.body.append(button);
  return button;
};

beforeEach(() => {
  drawnInput = TextInput;
  vi.stubGlobal("resolveDmsComponent", () => drawnInput);
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
});

afterEach(() => {
  app?.unmount();
  container?.remove();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("CellEditor keys", () => {
  it("cancels on Escape and saves nothing (fails when the blur after Escape saves)", async () => {
    const { input, events } = await mountEditor({ editor: TYPED, open: true });
    await untilFocused(input);
    key(input(), "Escape");
    input().blur();
    await settle();
    expect(events.cancel).toHaveBeenCalledOnce();
    expect(events.commit).not.toHaveBeenCalled();
  });

  it("saves a typed value on Enter and sends the keyboard to enterMove", async () => {
    const stays = await mountEditor({ editor: TYPED });
    key(stays.input(), "Enter");
    expect(stays.events.commit.mock.calls).toEqual([["stay"]]);
    app?.unmount();
    const moves = await mountEditor({ editor: TYPED, enterMove: "down" });
    key(moves.input(), "Enter");
    expect(moves.events.commit.mock.calls).toEqual([["down"]]);
  });

  it("saves on ArrowUp and ArrowDown before the input steps its value", async () => {
    const { input, events } = await mountEditor({ editor: TYPED });
    const seenByInput = vi.fn();
    input().addEventListener("keydown", seenByInput);
    const up = key(input(), "ArrowUp");
    expect(up.defaultPrevented).toBe(true);
    expect(seenByInput).not.toHaveBeenCalled();
    expect(events.commit.mock.calls).toEqual([["up"]]);
  });

  it("leaves the arrows to a picker's list", async () => {
    const { input, events } = await mountEditor({ editor: PICKED });
    const down = key(input(), "ArrowDown");
    expect(down.defaultPrevented).toBe(false);
    expect(events.commit).not.toHaveBeenCalled();
  });
});

describe("CellEditor after a cancel", () => {
  it("draws the host's value again and keeps the keyboard (fails when typed text survives Escape and the next blur applies it)", async () => {
    drawnInput = BufferedInput;
    const { input, events } = await mountEditor({ editor: TYPED, open: true });
    await untilFocused(input);
    type(input(), "7");
    key(input(), "Escape");
    await settle();
    expect(input().value).toBe("649");
    expect(document.activeElement).toBe(input());
    input().blur();
    await settle();
    expect(events.update).not.toHaveBeenCalled();
  });

  it("ignores the text the removed input applies as Escape draws it again (fails when the browser's blur of the removed input saves the typed text)", async () => {
    drawnInput = RemovalBlurInput;
    const { input, events } = await mountEditor({ editor: TYPED, open: true });
    await untilFocused(input);
    type(input(), "999");
    key(input(), "Escape");
    await settle();
    expect(events.update).not.toHaveBeenCalled();
    expect(input().value).toBe("649");
  });

  it("saves a new edit when the focus leaves (fails when Escape leaves the editor closing)", async () => {
    const { input, events } = await mountEditor({ editor: TYPED, open: true });
    await untilFocused(input);
    key(input(), "Escape");
    await settle();
    type(input(), "55");
    input().blur();
    await settle();
    expect(events.update.mock.calls).toEqual([["55"]]);
    expect(events.commit.mock.calls).toEqual([["leave"]]);
  });
});

describe("CellEditor focus", () => {
  it("saves once with the move leave when the focus leaves the cell, not when it enters a picker", async () => {
    const { input, events } = await mountEditor({ editor: TYPED, open: true });
    await untilFocused(input);
    const popper = document.createElement("div");
    popper.setAttribute(POPPER, "");
    const option = document.createElement("button");
    popper.append(option);
    document.body.append(popper);
    input().focus();
    option.focus();
    await settle();
    expect(events.commit).not.toHaveBeenCalled();
    input().focus();
    input().blur();
    await settle();
    expect(events.commit.mock.calls).toEqual([["leave"]]);
  });

  it("does not save twice when Enter blurs the input", async () => {
    const { input, events } = await mountEditor({ editor: TYPED, open: true });
    await untilFocused(input);
    key(input(), "Enter");
    await settle();
    expect(events.commit.mock.calls).toEqual([["stay"]]);
  });

  it("keeps the keyboard in the input after Enter while it is drawn (fails when a second refusal strands the editor)", async () => {
    const { input, events } = await mountEditor({ editor: TYPED, open: true });
    await settle();
    key(input(), "Enter");
    await settle();
    expect(document.activeElement).toBe(input());
    key(input(), "Enter");
    await settle();
    expect(events.commit.mock.calls).toEqual([["stay"], ["stay"]]);
  });

  it("takes the keyboard back on a refusal only while the keyboard is in the cell (fails when it pulls the focus from where the user went)", async () => {
    const { input, props } = await mountEditor({ editor: TYPED, open: true });
    await settle();
    const next = elsewhere();
    next.focus();
    props.invalid = true;
    await settle();
    expect(document.activeElement).toBe(next);
    props.invalid = false;
    await settle();
    next.blur();
    props.invalid = true;
    await settle();
    expect(document.activeElement).toBe(input());
  });

  it("focuses its input when mounted open", async () => {
    const { input } = await mountEditor({ editor: TYPED, open: true });
    await settle();
    expect(document.activeElement).toBe(input());
  });

  it("focuses the typed control before a button (fails when a colour cell focuses its swatch)", async () => {
    drawnInput = SwatchInput;
    const { input } = await mountEditor({ editor: TYPED, open: true });
    await settle();
    expect(document.activeElement).toBe(input());
  });
});

describe("CellEditor values", () => {
  it("saves a pick at once, after the value it picked", async () => {
    const { input, events } = await mountEditor({ editor: PICKED });
    type(input(), "189");
    expect(events.update.mock.calls).toEqual([["189"]]);
    expect(events.commit.mock.calls).toEqual([["stay"]]);
    expect(events.update.mock.invocationCallOrder[0]).toBeLessThan(
      events.commit.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("never clears the value by a pick (fails when picking the current day again empties it)", async () => {
    drawnInput = ClearingPicker;
    const { events } = await mountEditor({ editor: PICKED });
    container?.querySelector("button")?.click();
    expect(events.update).not.toHaveBeenCalled();
    expect(events.commit.mock.calls).toEqual([["stay"]]);
  });

  it("saves no unreadable value: Enter keeps it marked invalid, leaving cancels it (fails when a typo clears the stored value)", async () => {
    drawnInput = DurationInput;
    const { input, events } = await mountEditor({ editor: TYPED, open: true });
    await untilFocused(input);
    type(input(), "abc");
    key(input(), "Enter");
    await settle();
    expect(events.commit).not.toHaveBeenCalled();
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(input());
    input().blur();
    await settle();
    expect(events.commit).not.toHaveBeenCalled();
    expect(events.cancel).toHaveBeenCalledOnce();
  });
});
