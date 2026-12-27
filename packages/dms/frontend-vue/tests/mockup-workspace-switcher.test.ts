// @vitest-environment jsdom
import { createApp, defineComponent, h, type App, type Component } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MockupWorkspaceSwitcher from "../layers/dms-ui/app/entries/components/block-preview/MockupWorkspaceSwitcher";
import type { PreviewWorkspace } from "../layers/dms-ui/app/entries/utils/blockPreview";
import { flush, posted, stubMenuRuntime } from "./helpers/mockup-sidebar";
import { UIcon } from "./helpers/mockup-runtime";

let app: App | undefined;
let host: HTMLDivElement;

const WORKSPACE: PreviewWorkspace = {
  tenants: [
    { id: "acme", name: "Acme Logistics", plan: "Pro" },
    { id: "nordic", name: "Nordic Freight" },
    { id: "blue", name: "Blue Cargo", plan: "Trial" },
  ],
  active: "acme",
  hidden: [{ entity: "orders", shown: 3, total: 9 }],
};

/** Keeps the popover's trigger and its content in the page, open or not. */
const UPopover = defineComponent({
  props: { open: Boolean, content: { type: Object, default: undefined } },
  emits: ["update:open"],
  setup:
    (props, { slots, attrs, emit }) =>
    () =>
      h(
        "div",
        {
          ...attrs,
          "data-open": String(props.open),
          onClick: () => emit("update:open", true),
        },
        [slots.default?.(), slots.content?.()],
      ),
});

/** Prints the key a banner translates and the part it slots in. */
const I18nT = defineComponent({
  props: { keypath: { type: String, required: true }, tag: String },
  setup:
    (props, { slots }) =>
    () =>
      h("span", [props.keypath, ": ", slots.name?.()]),
});

beforeEach(() => {
  stubMenuRuntime();
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, params?: Record<string, string | number>) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
  }));
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.unstubAllGlobals();
});

async function mount(
  component: Component,
  props: Record<string, PreviewWorkspace | boolean>,
): Promise<void> {
  app = createApp(component, props);
  app.component("UPopover", UPopover);
  app.component("UIcon", UIcon);
  app.component("I18nT", I18nT);
  app.mount(host);
  await flush();
}

const click = async (selector: string) => {
  host.querySelector<HTMLElement>(selector)?.click();
  await flush();
};

describe("the mockup's workspace switcher", () => {
  it("draws the active tenant on its trigger, its plan over its name, and lists every tenant with the active one marked (fails when the trigger names another tenant, or the list drops one)", async () => {
    await mount(MockupWorkspaceSwitcher, { workspace: WORKSPACE });

    const trigger = host.querySelector("[data-dms-mockup-workspace-trigger]");
    expect(trigger?.textContent).toContain("Pro");
    expect(trigger?.textContent).toContain("Acme Logistics");
    expect(trigger?.textContent).toContain("A");
    expect(
      [...host.querySelectorAll("[data-dms-mockup-workspace]")].map((row) =>
        row.getAttribute("data-dms-mockup-workspace"),
      ),
    ).toEqual(["acme", "nordic", "blue"]);
    expect(
      [...host.querySelectorAll("[data-dms-mockup-workspace]")].map((row) =>
        row.getAttribute("aria-current"),
      ),
    ).toEqual(["true", null, null]);
    expect(host.textContent).toContain("Trial");
  });

  it("tells the embedding page the tenant picked, once, and nothing for the tenant already active (fails when a pick posts nothing, posts the wrong id, or re-posts the active tenant)", async () => {
    await mount(MockupWorkspaceSwitcher, { workspace: WORKSPACE });

    await click('[data-dms-mockup-workspace="nordic"]');
    expect(posted("tenant")).toEqual([
      { channel: "dms-preview", type: "tenant", id: "nordic" },
    ]);

    await click('[data-dms-mockup-workspace="acme"]');
    expect(posted("tenant")).toHaveLength(1);
  });

  it("keeps the trigger and its list reachable while the frame inspects: both carry the sidebar's attribute (fails when a click on the switcher is swallowed by the block inspector)", async () => {
    await mount(MockupWorkspaceSwitcher, { workspace: WORKSPACE });

    expect(
      host
        .querySelector("[data-dms-mockup-workspace-list]")
        ?.hasAttribute("data-dms-preview-navigation"),
    ).toBe(true);
    expect(
      host
        .querySelector("[data-dms-mockup-workspace-trigger]")
        ?.closest("[data-dms-preview-navigation]"),
    ).not.toBeNull();
  });

  it("shows the initial alone on the folded rail (fails when the rail draws the name and plan)", async () => {
    await mount(MockupWorkspaceSwitcher, {
      workspace: WORKSPACE,
      collapsed: true,
    });

    const trigger = host.querySelector("[data-dms-mockup-workspace-trigger]");
    expect(trigger?.textContent?.trim()).toBe("A");
  });

  it("shows the whole emoji a name starts with (fails when half of it is cut off)", async () => {
    await mount(MockupWorkspaceSwitcher, {
      workspace: {
        tenants: [{ id: "a", name: "🚀 Rocket" }],
        active: "a",
        hidden: [],
      },
      collapsed: true,
    });

    const trigger = host.querySelector("[data-dms-mockup-workspace-trigger]");
    expect(trigger?.textContent?.trim()).toBe("🚀");
  });

  it("draws the workspace a spec names as a fixed switcher: its name and plan, no caret, and a click opens nothing (fails when the fixed one opens its list or draws the caret, or a switcher with tenants loses its caret)", async () => {
    const fixed: PreviewWorkspace = {
      tenants: [{ id: "declared", name: "Atelier Lumen", plan: "PRO" }],
      active: "declared",
      hidden: [],
      fixed: true,
    };
    await mount(MockupWorkspaceSwitcher, { workspace: fixed });

    const trigger = host.querySelector("[data-dms-mockup-workspace-trigger]");
    expect(trigger?.textContent).toContain("PRO");
    expect(trigger?.textContent).toContain("Atelier Lumen");
    expect(trigger?.getAttribute("aria-disabled")).toBe("true");
    expect(trigger?.querySelector("[name='i-ph-caret-up-down']")).toBeNull();
    await click("[data-dms-mockup-workspace-trigger]");
    expect(host.firstElementChild?.getAttribute("data-open")).toBe("false");
  });

  it("opens the list of a workspace with no fixed flag on a click (fails when every switcher is inert)", async () => {
    await mount(MockupWorkspaceSwitcher, { workspace: WORKSPACE });

    expect(
      host
        .querySelector("[data-dms-mockup-workspace-trigger]")
        ?.getAttribute("aria-disabled"),
    ).toBeNull();
    await click("[data-dms-mockup-workspace-trigger]");
    expect(host.firstElementChild?.getAttribute("data-open")).toBe("true");
  });
});
