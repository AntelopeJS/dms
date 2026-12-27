// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, type App } from "vue";
import DropZone from "../layers/dms-ui/app/components/drop-zone/DropZone.vue";
import { defined } from "./helpers/defined";

let app: App | undefined;

interface DropZoneMount {
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  class?: string;
  onSelect?: (files: File[]) => void;
  onRefuse?: (files: File[], selected: File[]) => void;
}

function mount(props: DropZoneMount = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({
      setup: () => () =>
        h(DropZone, props, {
          default: ({ dragging }: { dragging: boolean }) =>
            h("span", { id: "state" }, dragging ? "dragging" : "idle"),
        }),
    }),
  );
  app.mount(host);
  return {
    host,
    label: defined(host.querySelector("label")),
    input: defined(host.querySelector("input")),
    state: () => defined(host.querySelector("#state")).textContent,
  };
}

function dragEvent(type: string, files: File[] = []) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: { files } });
  return event;
}

function png() {
  return new File(["a"], "a.png", { type: "image/png" });
}

function pdf() {
  return new File(["b"], "b.pdf", { type: "application/pdf" });
}

function pick(input: HTMLInputElement, files: File[]) {
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change", { bubbles: true }));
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

describe("DmsDropZone", () => {
  it("emits only the dropped files that match accept", () => {
    const onSelect = vi.fn();
    const { label } = mount({ accept: "image/*", multiple: true, onSelect });
    label.dispatchEvent(dragEvent("drop", [png(), pdf()]));

    expect(onSelect).toHaveBeenCalledWith([
      expect.objectContaining({ name: "a.png" }),
    ]);
  });

  it("emits nothing for a drop where no file matches accept", () => {
    const onSelect = vi.fn();
    const { label } = mount({ accept: ".png", onSelect });
    label.dispatchEvent(dragEvent("drop", [pdf()]));

    expect(onSelect).not.toHaveBeenCalled();
  });

  it("keeps the first dropped file when it takes only one", () => {
    const onSelect = vi.fn();
    const { label } = mount({ onSelect });
    label.dispatchEvent(dragEvent("drop", [png(), pdf()]));

    expect(onSelect.mock.calls[0]?.[0]).toHaveLength(1);
  });

  it("emits the files picked through the input", () => {
    const onSelect = vi.fn();
    const { input } = mount({ multiple: true, onSelect });
    pick(input, [png(), pdf()]);

    expect(onSelect.mock.calls[0]?.[0]).toHaveLength(2);
  });

  it("ignores drops and marks the input disabled when disabled", () => {
    const onSelect = vi.fn();
    const { label, input } = mount({ disabled: true, onSelect });
    label.dispatchEvent(dragEvent("dragenter"));
    label.dispatchEvent(dragEvent("drop", [png()]));

    expect(input.disabled).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("shows the dragging state on dragenter and clears it on dragleave", async () => {
    const { label, state } = mount();
    label.dispatchEvent(dragEvent("dragenter"));
    await nextTick();
    expect(state()).toBe("dragging");

    label.dispatchEvent(dragEvent("dragleave"));
    await nextTick();
    expect(state()).toBe("idle");
  });

  it("stays dragging while the pointer moves between the zone's own children", async () => {
    const { label, state } = mount();
    label.dispatchEvent(dragEvent("dragenter"));
    label.dispatchEvent(dragEvent("dragenter"));
    label.dispatchEvent(dragEvent("dragleave"));
    await nextTick();

    expect(state()).toBe("dragging");
  });

  it("clears the dragging state on drop", async () => {
    const { label, state } = mount();
    label.dispatchEvent(dragEvent("dragenter"));
    label.dispatchEvent(dragEvent("drop", [png()]));
    await nextTick();

    expect(state()).toBe("idle");
  });

  it("wraps a visually hidden file input the keyboard reaches, with accept and multiple", () => {
    const { label, input } = mount({ accept: "image/*", multiple: true });

    expect(label.contains(input)).toBe(true);
    expect(input.type).toBe("file");
    expect(input.accept).toBe("image/*");
    expect(input.multiple).toBe(true);
    expect(input.classList.contains("sr-only")).toBe(true);
    expect(input.tabIndex).toBe(0);
  });

  it("lets a caller's class replace the root class it conflicts with", () => {
    const { label } = mount({ class: "rounded-md border-solid" });

    expect(label.classList.contains("rounded-md")).toBe(true);
    expect(label.classList.contains("rounded-lg")).toBe(false);
    expect(label.classList.contains("border-dashed")).toBe(false);
  });

  it("carries the static dropZone atom marker on the label and the input", () => {
    const { label, input } = mount();

    expect(label.getAttribute("data-dms-atom")).toBe("dropZone");
    expect(input.getAttribute("data-dms-atom")).toBe("dropZone");
  });
});

describe("DmsDropZone accept", () => {
  it.each([
    [".PNG", "a.png", "", true],
    ["image/*", "x", "image/webp", true],
    ["image/png", "x", "image/jpeg", false],
    [".png, .jpg", "a.pdf", "application/pdf", false],
    ["", "a.pdf", "application/pdf", true],
  ])("accept %s keeps a drop of %s (%s): %s", (accept, name, type, kept) => {
    const onSelect = vi.fn();
    const onRefuse = vi.fn();
    const { label } = mount({ accept, onSelect, onRefuse });
    label.dispatchEvent(dragEvent("drop", [new File(["x"], name, { type })]));

    expect(onSelect).toHaveBeenCalledTimes(kept ? 1 : 0);
    expect(onRefuse).toHaveBeenCalledTimes(kept ? 0 : 1);
  });
});
