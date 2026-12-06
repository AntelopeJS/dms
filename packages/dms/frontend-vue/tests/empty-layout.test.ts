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
    h("button", { "aria-label": attrs["aria-label"] }, slots.default?.()),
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
  host.querySelector('button[aria-label="empty_layout.theme_toggle"]');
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
    expect(main().classList.contains("min-h-[30rem]")).toBe(true);
    expect(fillHeightSeen()).toBe("true");
  });
});
