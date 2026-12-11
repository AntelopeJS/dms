// @vitest-environment jsdom
/**
 * A chart block redraws when a mockup switches design system: the switch sets
 * the new variables through the preview's variables sheet, which marks `<html>`
 * with an attribute and changes no class or style.
 *
 * @packageDocumentation
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApp, defineComponent, h, nextTick, watch } from "vue";
import { useThemeRevision } from "../layers/dms-ui/app/composables/chart/useThemeRevision";
import { applyVariables } from "../layers/dms-ui/app/entries/composables/block-preview/previewVariables";

let unmount: (() => void) | undefined;

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.documentElement.removeAttribute("data-dms-preview-variables");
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
});
