import { afterEach, describe, expect, it, vi } from "vitest";
import { defu } from "defu";
import { reactive } from "vue";
import dmsAppConfig from "../layers/dms-layout/app/app.config";
import { themeOverride } from "../layers/dms-ui/app/entries/utils/atoms";

/** The app config the renderer builds: copies of the layers merged, highest first. */
function useLayers(...layers: object[]) {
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
});

describe("themeOverride", () => {
  it("leaves out the DMS's own config for the Nuxt UI component of the key", () => {
    useLayers();

    expect(themeOverride("badge")).toBeUndefined();
    expect(themeOverride("card")).toBeUndefined();
    expect(themeOverride("table")).toBeUndefined();
  });

  it("gives what a layer above the DMS sets under a key the DMS also sets", () => {
    useLayers({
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
    useLayers(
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
    useLayers({ ui: { tableTabs: tabs } });

    expect(themeOverride("tableTabs")).toEqual(tabs);
  });

  it("follows a development edit of the app config, made in place", () => {
    const config = reactive(structuredClone(dmsAppConfig));
    vi.stubGlobal("useDmsAppConfig", () => config);
    expect(themeOverride("badge")).toBeUndefined();

    config.ui.badge.slots.base = "rounded-none";

    expect(themeOverride("badge")).toEqual({ slots: { base: "rounded-none" } });
  });

  it("gives nothing for a key no layer sets, or sets to something else than a config", () => {
    useLayers({ ui: { tableViews: "uppercase" } });

    expect(themeOverride("tableTabs")).toBeUndefined();
    expect(themeOverride("tableViews")).toBeUndefined();
  });
});
