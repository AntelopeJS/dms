// @vitest-environment jsdom
import type { ShadowStyle } from "@antelopejs/dms-design";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, h, nextTick, type App } from "vue";
import DesignShadow from "../layers/dms-ui/app/entries/components/block-preview/design-system/DesignShadow";
import type { DesignChange } from "../layers/dms-ui/app/entries/utils/designSystemEdits";
import { patchOf } from "../layers/dms-ui/app/entries/utils/designSystemEdits";
import { defined } from "./helpers/defined";
import { UButton } from "./helpers/mockup-ui-stubs";

let app: App | undefined;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host?.remove();
  vi.unstubAllGlobals();
});

async function mount(props: {
  current: ShadowStyle | undefined;
  disabled?: boolean;
}): Promise<DesignChange[]> {
  const committed: DesignChange[] = [];
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({
    render: () =>
      h(DesignShadow, {
        disabled: false,
        ...props,
        onCommit: (change: DesignChange) => committed.push(change),
      }),
  });
  app.component("UButton", UButton);
  app.mount(host);
  await nextTick();
  return committed;
}

const presets = () => [
  ...host.querySelectorAll<HTMLElement>("[data-dms-design-shadow]"),
];

describe("the panel's shadow control", () => {
  it("offers one preset per style in the order the surface lists them, each drawing a sample of its shadow (fails when a style is missing or its sample reads another style's variable)", async () => {
    await mount({ current: "soft" });

    expect(presets().map((preset) => preset.dataset.dmsDesignShadow)).toEqual([
      "soft",
      "none",
      "hard",
      "diffuse",
      "glow",
    ]);
    expect(
      presets().map(
        (preset) =>
          preset.querySelector("[data-dms-design-shadow-sample]")?.className,
      ),
    ).toEqual([
      expect.stringContaining("shadow-(--dms-shadow-card)"),
      expect.stringContaining("shadow-none"),
      expect.stringContaining("shadow-(--dms-shadow-hard)"),
      expect.stringContaining("shadow-(--dms-shadow-diffuse)"),
      expect.stringContaining("shadow-(--dms-shadow-glow)"),
    ]);
  });

  it("lights the preset of the style the cards and the controls share, and none while they differ, saying so (fails when two presets are lit, or a mixed surface lights one)", async () => {
    await mount({ current: "hard" });
    expect(presets().map((preset) => preset.ariaPressed)).toEqual([
      "false",
      "false",
      "true",
      "false",
      "false",
    ]);
    expect(host.querySelector("[data-dms-design-readout]")).toBeNull();
    app?.unmount();
    host.remove();

    await mount({ current: undefined });
    expect(presets().map((preset) => preset.ariaPressed)).toEqual(
      Array(5).fill("false"),
    );
    expect(
      defined(host.querySelector("[data-dms-design-readout='shadow']"))
        .textContent,
    ).toContain("shadow_mixed");
  });

  it("commits the change that sets both shadows to the style picked (fails when a click writes the card's shadow only, or commits nothing)", async () => {
    const committed = await mount({ current: "soft" });

    defined(
      presets().find((preset) => preset.dataset.dmsDesignShadow === "glow"),
    ).click();

    expect(committed.map(patchOf)).toEqual([
      {
        theme: {
          components: {
            surface: { "*": { cardShadow: "glow", controlShadow: "glow" } },
          },
        },
      },
    ]);
  });

  it("writes the soft preset as the removal of both shadows, so the design system holds nothing for the default (fails when the preset writes soft by name)", async () => {
    const committed = await mount({ current: "hard" });

    defined(
      presets().find((preset) => preset.dataset.dmsDesignShadow === "soft"),
    ).click();

    expect(committed.map(patchOf)).toEqual([
      {
        theme: {
          components: {
            surface: { "*": { cardShadow: null, controlShadow: null } },
          },
        },
      },
    ]);
  });

  it("disables every preset in a locked design system (fails when a locked panel still writes)", async () => {
    const committed = await mount({ current: "soft", disabled: true });

    expect(presets().every((preset) => preset.hasAttribute("disabled"))).toBe(
      true,
    );
    expect(committed).toEqual([]);
  });
});
