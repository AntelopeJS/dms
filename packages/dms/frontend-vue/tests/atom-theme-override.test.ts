import { afterEach, describe, expect, it, vi } from "vitest";
import { defu } from "defu";
import { createSSRApp, defineComponent, h, reactive, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import dmsAppConfig from "../layers/dms-layout/app/app.config";
import { themeOverride } from "../layers/dms-ui/app/entries/utils/atoms";

function stubAppConfigFromLayers(...layers: object[]) {
  const merged = reactive(
    defu(
      {},
      ...[...layers, dmsAppConfig].map((layer) => structuredClone(layer)),
    ),
  );
  vi.stubGlobal("useDmsAppConfig", () => merged);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("themeOverride", () => {
  it("leaves out the DMS's own config for the Nuxt UI component of the key", () => {
    stubAppConfigFromLayers();

    expect(themeOverride("badge")).toBeUndefined();
    expect(themeOverride("card")).toBeUndefined();
    expect(themeOverride("table")).toBeUndefined();
  });

  it("gives what a layer above the DMS sets under a key the DMS also sets", () => {
    stubAppConfigFromLayers({
      ui: {
        badge: {
          slots: { base: "rounded-none" },
          variants: { size: { md: { base: "h-6" } } },
          compoundVariants: [{ color: "success", class: "ring" }],
        },
      },
    });

    expect(themeOverride("badge")).toEqual({
      slots: { base: "rounded-none" },
      variants: { size: { md: { base: "h-6" } } },
      compoundVariants: [{ color: "success", class: "ring" }],
    });
  });

  it("gives every layer above the DMS, the highest's string winning", () => {
    stubAppConfigFromLayers(
      { ui: { card: { slots: { root: "rounded-none" } } } },
      {
        ui: {
          card: {
            slots: { root: "rounded-xs", header: "py-1" },
            compoundVariants: [{ class: { root: "module-card" } }],
          },
        },
      },
    );

    expect(themeOverride("card")).toEqual({
      slots: { root: "rounded-none", header: "py-1" },
      compoundVariants: [{ class: { root: "module-card" } }],
    });
  });

  it("gives a layer's entry whole under a key the DMS does not set", () => {
    const tabs = { slots: { tab: "uppercase" } };
    stubAppConfigFromLayers({ ui: { tableTabs: tabs } });

    expect(themeOverride("tableTabs")).toEqual(tabs);
  });

  it("follows a development edit of the app config, made in place in the browser", () => {
    vi.stubEnv("SSR", false);
    const config = reactive(structuredClone(dmsAppConfig));
    vi.stubGlobal("useDmsAppConfig", () => config);
    expect(themeOverride("badge")).toBeUndefined();

    config.ui.badge.slots.base = "rounded-none";

    expect(themeOverride("badge")).toEqual({ slots: { base: "rounded-none" } });
  });

  it("reads the app config once for every component a server renders (fails when each one compares the config again)", async () => {
    vi.stubEnv("SSR", true);
    const reads = vi.fn<() => void>();
    const config = reactive({
      get ui() {
        reads();
        return { card: { slots: { root: "rounded-none" } } };
      },
    });
    vi.stubGlobal("useDmsAppConfig", () => config);
    const Atom = defineComponent(() => {
      ref(0).value += 1;
      const theme = JSON.stringify(themeOverride("card"));
      return () => theme;
    });

    const html = await renderToString(
      createSSRApp({ render: () => [h(Atom), h(Atom), h(Atom)] }),
    );

    expect(html.match(/rounded-none/g)).toHaveLength(3);
    expect(reads).toHaveBeenCalledOnce();
  });

  it("gives the next page a server renders what changed in the config since (fails when the first page's read is kept)", async () => {
    vi.stubEnv("SSR", true);
    const config = reactive(structuredClone(dmsAppConfig));
    vi.stubGlobal("useDmsAppConfig", () => config);
    const Atom = defineComponent(() => {
      const theme = JSON.stringify(themeOverride("badge") ?? "none");
      return () => theme;
    });
    const page = () => renderToString(createSSRApp(Atom));
    expect(await page()).toContain("none");

    config.ui.badge.slots.base = "rounded-none";

    expect(await page()).toContain("rounded-none");
  });

  it("gives nothing for a key no layer sets, or sets to something else than a config", () => {
    stubAppConfigFromLayers({ ui: { tableViews: "uppercase" } });

    expect(themeOverride("tableTabs")).toBeUndefined();
    expect(themeOverride("tableViews")).toBeUndefined();
  });
});
