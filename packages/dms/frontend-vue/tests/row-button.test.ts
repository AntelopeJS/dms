// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, type App } from "vue";
import RowButton from "../layers/dms-ui/app/components/row-button/RowButton.vue";
import { defined } from "./helpers/defined";

let app: App | undefined;

interface RowButtonMount {
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  class?: string | Record<string, boolean>;
  onClick?: (event: MouseEvent) => void;
}

function mount(props: RowButtonMount) {
  const host = document.createElement("div");
  app = createApp(
    defineComponent({
      setup: () => () => h(RowButton, props, () => h("span", "Row")),
    }),
  );
  app.mount(host);
  return defined(host.querySelector("button"));
}

beforeEach(() => {
  vi.stubGlobal("useDmsAppConfig", () => ({}));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

describe("DmsRowButton", () => {
  it("fills its row and starts its content at the start edge", () => {
    const button = mount({});

    expect(button.classList.contains("w-full")).toBe(true);
    expect(button.classList.contains("text-start")).toBe(true);
    expect(button.textContent).toBe("Row");
  });

  it("is a button of type button, so a row in a form never submits it", () => {
    expect(mount({}).type).toBe("button");
  });

  it("takes the type it is given", () => {
    expect(mount({ type: "submit" }).type).toBe("submit");
  });

  it("emits click", () => {
    const onClick = vi.fn();
    mount({ onClick }).click();

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("does nothing when disabled", () => {
    const onClick = vi.fn();
    const button = mount({ onClick, disabled: true });
    button.click();

    expect(button.disabled).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("lets a caller's class replace the root class it conflicts with", () => {
    const button = mount({ class: "gap-2.5 rounded-md" });

    expect(button.classList.contains("gap-2.5")).toBe(true);
    expect(button.classList.contains("gap-3")).toBe(false);
    expect(button.classList.contains("rounded-md")).toBe(true);
  });

  it("merges a class given as an object, as a :class binding gives it", () => {
    const button = mount({ class: { "gap-2.5": true, "rounded-md": false } });

    expect(button.classList.contains("gap-2.5")).toBe(true);
    expect(button.classList.contains("gap-3")).toBe(false);
    expect(button.classList.contains("rounded-md")).toBe(false);
  });

  it("carries the static rowButton atom marker the design-system lint reads", () => {
    expect(mount({}).getAttribute("data-dms-atom")).toBe("rowButton");
  });
});
