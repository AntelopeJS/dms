// @vitest-environment jsdom
import {
  createApp,
  h,
  nextTick,
  type App,
  type FunctionalComponent,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EmptyLayout from "../layers/dms-layout/app/custom-layouts/EmptyLayout.vue";
import { usePageFillHeight } from "../layers/dms-layout/app/composables/layout/usePageFillHeight";
import {
  installShellRuntime,
  registerShellUi,
} from "./helpers/live-shell-runtime";
import { defined } from "./helpers/defined";
import { supportColorModes } from "./fixtures/dms-design";

interface EmptyLayoutProps {
  hideBrand?: boolean;
  hideFooter?: boolean;
  fillHeight?: boolean;
}

const FillHeightProbe: FunctionalComponent = () =>
  h("output", String(usePageFillHeight().value));

let app: App | undefined;
let host: HTMLDivElement;
let disposeRuntime: () => void;

async function mount(props: EmptyLayoutProps = {}): Promise<void> {
  host = document.createElement("div");
  document.body.append(host);
  app = createApp(() =>
    h(EmptyLayout, props, { default: () => h(FillHeightProbe) }),
  );
  registerShellUi(app);
  app.component("UButton", (_, { attrs, slots }) =>
    h(
      "button",
      {
        "aria-label": attrs["aria-label"],
        title: attrs.title,
        disabled: attrs.disabled,
      },
      slots.default?.(),
    ),
  );
  app.component("UIcon", { render: () => null });
  app.component("DmsAppLogo", { render: () => h("img", { alt: "logo" }) });
  app.mount(host);
  await nextTick();
}

const stage = (): HTMLElement =>
  defined(host.querySelector<HTMLElement>(":scope > div"));
const main = (): HTMLElement =>
  defined(host.querySelector<HTMLElement>("main[data-dms-page-content]"));
const logo = () => host.querySelector("header img");
const themeToggle = () =>
  host.querySelector<HTMLButtonElement>(
    'button[aria-label="empty_layout.theme_toggle"]',
  );
const footer = () => host.querySelector("footer");
const fillHeightSeen = () => host.querySelector("output")?.textContent;

beforeEach(async () => {
  disposeRuntime = await installShellRuntime("/kiosk");
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  disposeRuntime();
  vi.unstubAllGlobals();
});

describe("EmptyLayout without options", () => {
  it("draws the logo, the theme toggle and the footer around a page that grows", async () => {
    await mount();
    expect(logo()).not.toBeNull();
    expect(themeToggle()).not.toBeNull();
    expect(footer()).not.toBeNull();
    expect(stage().classList.contains("min-h-screen")).toBe(true);
    expect(main().classList.contains("flex-1")).toBe(true);
    expect(fillHeightSeen()).toBe("false");
  });
});

describe("EmptyLayout with hideBrand", () => {
  it("leaves out the logo and the theme toggle, and keeps the footer", async () => {
    await mount({ hideBrand: true });
    expect(logo()).toBeNull();
    expect(themeToggle()).toBeNull();
    expect(footer()).not.toBeNull();
  });
});

describe("EmptyLayout with hideFooter", () => {
  it("leaves out the footer, and keeps the logo and the theme toggle", async () => {
    await mount({ hideFooter: true });
    expect(footer()).toBeNull();
    expect(logo()).not.toBeNull();
    expect(themeToggle()).not.toBeNull();
  });
});

describe("EmptyLayout with fillHeight", () => {
  it("holds the window's height and tells the page to fill it", async () => {
    await mount({ fillHeight: true });
    expect(stage().classList.contains("h-dvh")).toBe(true);
    expect(stage().classList.contains("min-h-screen")).toBe(false);
    expect(main().classList.contains("flex-col")).toBe(true);
    expect(main().classList.contains("min-h-120")).toBe(true);
    expect(fillHeightSeen()).toBe("true");
  });
});

describe("EmptyLayout under a design system that supports one mode", () => {
  let restoreColorModes: (() => void) | undefined;

  afterEach(() => {
    restoreColorModes?.();
    restoreColorModes = undefined;
  });

  it.each(["dark", "light"] as const)(
    "disables the theme toggle and gives the %s-only reason as its title (fails when the toggle stays usable or says nothing)",
    async (mode) => {
      restoreColorModes = supportColorModes([mode]);
      await mount();

      expect(themeToggle()?.disabled).toBe(true);
      expect(themeToggle()?.title).toBe(
        `page.settings.appearance.mode_fixed_${mode}`,
      );
    },
  );

  it("keeps the theme toggle usable, titled as a toggle, while the design system supports both modes (fails when the toggle is disabled without a fixed mode)", async () => {
    await mount();

    expect(themeToggle()?.disabled).toBe(false);
    expect(themeToggle()?.title).toBe("empty_layout.theme_toggle");
  });
});
