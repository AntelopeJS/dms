import { computed, createSSRApp, h, ref, watch } from "vue";
import { renderToString } from "vue/server-renderer";
import { JSDOM } from "jsdom";
import { afterEach, expect, it, vi } from "vitest";
import ModuleCatalogTile from "../layers/dms-layout/app/entries/components/pages/modules/ModuleCatalogTile";
import { storeEntry } from "./helpers/module-store-catalog-fixtures";

afterEach(() => vi.unstubAllGlobals());

const SOURCE_NAME = "[modules.source.npm]";

/** The installed tile, with what the store says of its module. */
async function renderTile(store: Parameters<typeof storeEntry>[1] = {}) {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => `[${key}]` }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (value: string) => value,
  }));
  const app = createSSRApp({
    render: () =>
      h(ModuleCatalogTile, {
        entry: {
          id: "media",
          title: "Media",
          description: "Images and files",
          icon: "i-ph-image",
          version: "0.5.0",
          source: "npm",
          catalogCategory: "Content",
          hasAccess: true,
          landingSlug: "/modules/media",
          status: "live",
          readout: [],
        },
        to: "/media",
        storeEntry: storeEntry("media", store),
      }),
  });
  for (const name of ["DmsIconWell", "DmsStatusPill", "DmsCheckList"])
    app.component(name, () => null);
  app.component("UIcon", (props: { name?: string }) =>
    h("i", { "data-icon": props.name }),
  );
  app.component("UTooltip", (_props, { slots }) => slots.default?.());
  app.component("UButton", (props: { label?: string }) =>
    h("button", props.label),
  );
  return new JSDOM(await renderToString(app)).window.document;
}

/** The installed tile's footer facts: version, source and category. */
async function renderFacts() {
  const document = await renderTile();
  const version = [...document.querySelectorAll("span")].find(
    (span) => span.textContent?.trim() === "v0.5.0",
  );
  return [...(version?.parentElement?.children ?? [])];
}

function textOf(element: Element): string {
  return element.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

it("names the source beside its icon, as the store tile does", async () => {
  const facts = await renderFacts();
  expect(facts.map(textOf)).toEqual(["v0.5.0", "·", SOURCE_NAME, "· Content"]);
  expect(facts[2].querySelector(".sr-only")).toBeNull();
});

it.each(["unload", "load"] as const)(
  "shows the step that runs while the file is applied: %s",
  async (step) => {
    const document = await renderTile({
      state: "busy",
      operation: { moduleId: "media", kind: "apply", step, startedAt: 0 },
    });
    const running = document.querySelector('[data-icon="i-ph-circle-notch"]');
    expect(running && textOf(running.parentElement ?? running)).toBe(
      `[modules.store.steps.${step}]`,
    );
  },
);
