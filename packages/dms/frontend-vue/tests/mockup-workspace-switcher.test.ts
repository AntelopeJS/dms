// @vitest-environment jsdom
import { createApp, defineComponent, h, type App, type Component } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MockupTenantBanner from "../layers/dms-ui/app/entries/components/block-preview/MockupTenantBanner";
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
  setup:
    (_props, { slots, attrs }) =>
    () =>
      h("div", attrs, [slots.default?.(), slots.content?.()]),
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
});

describe("the tenant banner of the frame", () => {
  it("names the tenant active, bold, and counts the rows it sees of each entity the page holds, joined (fails when the counts are the first entity's alone, or the name is not the active tenant's)", async () => {
    await mount(MockupTenantBanner, {
      workspace: {
        ...WORKSPACE,
        active: "nordic",
        hidden: [
          { entity: "orders", shown: 3, total: 9 },
          { entity: "shipments", shown: 1, total: 4 },
        ],
      },
    });

    const banner = host.querySelector("[data-dms-mockup-tenant-banner]");
    expect(banner?.querySelector("b")?.textContent).toBe("Nordic Freight");
    expect(banner?.textContent).toContain("dms.mockup.tenant_banner");
    expect(banner?.textContent).toMatch(
      /Nordic Freight\s+dms\.mockup\.tenant_banner_hidden/,
    );
    expect(banner?.textContent).toContain(
      'dms.mockup.tenant_banner_hidden {"counts":"dms.mockup.tenant_banner_count {\\"shown\\":3,\\"total\\":9,\\"entity\\":\\"orders\\"}, dms.mockup.tenant_banner_count {\\"shown\\":1,\\"total\\":4,\\"entity\\":\\"shipments\\"}"}',
    );
  });

  it("says only who is active on a page that holds no tenant-scoped entity (fails when the banner claims hidden rows with none counted)", async () => {
    await mount(MockupTenantBanner, {
      workspace: { ...WORKSPACE, hidden: [] },
    });

    const banner = host.querySelector("[data-dms-mockup-tenant-banner]");
    expect(banner?.querySelector("b")?.textContent).toBe("Acme Logistics");
    expect(banner?.textContent).not.toContain("tenant_banner_hidden");
  });
});
