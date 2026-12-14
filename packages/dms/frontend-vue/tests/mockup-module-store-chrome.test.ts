// @vitest-environment jsdom
import { createApp, h, ref, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MockupModuleStore from "../layers/dms-ui/app/entries/components/block-preview/MockupModuleStore";
import {
  REGISTERED_APP_WIDGETS,
  REGISTERED_HEADER_ACTIONS,
} from "../layers/dms-ui/app/entries/composables/block-preview/registeredSidebarWidgets";
import type { PreviewStoreModule } from "../layers/dms-ui/app/entries/utils/blockPreview";
import { registerStoreComponents } from "./helpers/mockup-module-store-ui";

const module = (
  id: string,
  extra: Partial<PreviewStoreModule> = {},
): PreviewStoreModule => ({
  id,
  title: id,
  icon: "i-ph-cube",
  package: `@antelopejs/dms-${id}`,
  installed: true,
  pages: [],
  settings: [],
  ...extra,
});

const SAAS = module("saas");
const MAILING = module("mailing");
const FLEET = module("fleet", { package: undefined });
const SAAS_MISSING = module("saas", { installed: false });

/** What the dashboard registered: saas's by id prefix, mailing's by scope, one of the app. */
const HEADER_ACTIONS = [
  { id: "saas:invite", icon: "i-ph-user-plus", label: "$saas.invite" },
  { id: "digest", icon: "i-ph-envelope", label: "Digest", module: "mailing" },
  { id: "dev:mockups", icon: "i-ph-frame-corners", label: "Mockups" },
];
const APP_WIDGETS = [
  { id: "saas:usage", icon: "i-ph-gauge", label: "Usage" },
  { id: "queue", icon: "i-ph-queue", label: "Queue", module: "mailing" },
  { id: "assistant", icon: "i-ph-sparkle", label: "Assistant" },
];

let app: App | undefined;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => (text === "$saas.invite" ? "Invite" : text),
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

function mountStore(modules: PreviewStoreModule[]): void {
  app = createApp({ render: () => h(MockupModuleStore, { modules }) });
  app.provide(REGISTERED_HEADER_ACTIONS, ref(HEADER_ACTIONS));
  app.provide(REGISTERED_APP_WIDGETS, ref(APP_WIDGETS));
  registerStoreComponents(app);
  app.mount(host);
}

const card = (id: string) =>
  host.querySelector<HTMLElement>(`[data-dms-mockup-store-module="${id}"]`);

/** The icon and the label of each entry a card lists in a section. */
const entries = (id: string, section: string) =>
  [
    ...(card(id)?.querySelectorAll(
      `[data-dms-mockup-store-section="${section}"] li`,
    ) ?? []),
  ].map((item) => [
    item.querySelector("[data-icon]")?.getAttribute("data-icon"),
    item.textContent?.trim(),
  ]);

describe("the header actions and app widgets on a module's store card", () => {
  it("lists what the dashboard registered for an installed module, by id prefix or by scope, an icon and a label each, and none of another's or the app's (fails when a section is missing, a prefix or a scope is not matched, a label stays an i18n key, or an action of the app lands on a card)", () => {
    mountStore([SAAS, MAILING, FLEET]);

    expect(entries("saas", "header-actions")).toEqual([
      ["i-ph-user-plus", "Invite"],
    ]);
    expect(entries("saas", "app-widgets")).toEqual([["i-ph-gauge", "Usage"]]);
    expect(entries("mailing", "header-actions")).toEqual([
      ["i-ph-envelope", "Digest"],
    ]);
    expect(entries("mailing", "app-widgets")).toEqual([
      ["i-ph-queue", "Queue"],
    ]);
    expect(
      card("fleet")?.querySelector("[data-dms-mockup-store-section]"),
    ).toBeNull();
  });

  it("lists nothing for a module the project does not run (fails when a card of a module to install shows what the dashboard has registered)", () => {
    mountStore([SAAS_MISSING]);

    expect(
      card("saas")?.querySelector("[data-dms-mockup-store-section]"),
    ).toBeNull();
  });
});
