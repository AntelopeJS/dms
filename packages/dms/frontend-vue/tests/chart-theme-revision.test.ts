// @vitest-environment jsdom
/**
 * A chart block redraws when a mockup switches design system: the switch sets
 * the new variables through the preview's variables sheet, which marks `<html>`
 * with an attribute and changes no class or style. It also redraws once a
 * change to the platform system's `design/` is applied, which replaces the
 * stylesheet and leaves `<html>` as it was, and once Nuxt UI writes the names
 * of the palettes again, after that stylesheet. It does not when the frame writes
 * its layout on `<html>`.
 *
 * @packageDocumentation
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApp, defineComponent, h, nextTick, watch } from "vue";
import { useThemeRevision } from "../layers/dms-ui/app/composables/chart/useThemeRevision";
import { designApplied } from "../layers/dms-ui/app/entries/utils/designRevision";
import { applyVariables } from "../layers/dms-ui/app/entries/composables/block-preview/previewVariables";

let unmount: (() => void) | undefined;

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.documentElement.removeAttribute("data-dms-preview-variables");
  document.documentElement.removeAttribute("style");
  document.documentElement.removeAttribute("class");
});

function mountChart() {
  let redraws = 0;
  const host = document.createElement("div");
  const app = createApp(
    defineComponent({
      setup() {
        const revision = useThemeRevision();
        watch(revision, () => (redraws += 1));
        return () => h("div");
      },
    }),
  );
  app.mount(host);
  unmount = () => app.unmount();
  return { redraws: () => redraws };
}

describe("chart theme revision", () => {
  it("counts a design system switch (fails when only class, data-theme and style are observed)", async () => {
    const chart = mountChart();
    applyVariables({ light: { "--dms-chart-1": "rgb(1, 2, 3)" } });
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve));
    expect(chart.redraws()).toBe(1);

    applyVariables({ light: { "--dms-chart-1": "rgb(9, 8, 7)" } });
    await new Promise((resolve) => setTimeout(resolve));
    expect(chart.redraws()).toBe(2);
  });

  it("counts a change to the platform design system applied by a stylesheet update (fails when only `<html>` is observed)", async () => {
    const chart = mountChart();
    designApplied();
    await nextTick();
    expect(chart.redraws()).toBe(1);
  });

  it("counts the palette names Nuxt UI writes after the stylesheet, and no other style of `<head>` (fails when the chart reads only at the update, or at every style written)", async () => {
    const palette = document.createElement("style");
    palette.id = "nuxt-ui-colors";
    const other = document.createElement("style");
    document.head.append(palette, other);
    const settled = () => new Promise((resolve) => setTimeout(resolve));
    const chart = mountChart();
    await nextTick();

    other.textContent = ":root { --ui-radius: 2px; }";
    await settled();
    expect(chart.redraws()).toBe(0);

    palette.textContent = ":root { --ui-color-primary-400: red; }";
    await settled();
    expect(chart.redraws()).toBe(1);
    palette.remove();
    other.remove();
  });

  it("leaves the frame's layout variables out, and still counts a theme variable or a dark class set with them (fails when any write of the style of `<html>` reads the colours again, or when no style is a theme)", async () => {
    const { style, classList } = document.documentElement;
    const settled = () => new Promise((resolve) => setTimeout(resolve));
    const chart = mountChart();
    await nextTick();

    style.setProperty("--dms-side-panel-top", "64px");
    await settled();
    style.setProperty("--dms-side-rail-width", "40px");
    await settled();
    expect(chart.redraws()).toBe(0);

    style.setProperty("--dms-side-panel-top", "65px");
    style.setProperty("--ui-primary", "rgb(1, 2, 3)");
    await settled();
    expect(chart.redraws()).toBe(1);

    style.setProperty("--dms-side-rail-width", "0px");
    classList.add("dark");
    await settled();
    expect(chart.redraws()).toBe(2);
  });
});
