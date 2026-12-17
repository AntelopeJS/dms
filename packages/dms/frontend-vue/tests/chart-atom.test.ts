// @vitest-environment jsdom
/**
 * A chart reads the design system's chart atom from the `--dms-chart-*`
 * variables where its colours are read: unset, every setting is the look the
 * chart had before the atom, and a changed design reaches a chart that reads
 * again.
 *
 * @packageDocumentation
 */
import { SETTING_CHOICES } from "@antelopejs/dms-design";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readChartAtom } from "../layers/dms-ui/app/entries/composables/chart/chartAtom";
import { clearChartColorCache } from "../layers/dms-ui/app/composables/chart/useChartTheme";
import {
  addChartRule,
  chartVariables,
  stubChartCss,
} from "./helpers/chart-css";

const TODAY = {
  barRadius: 4,
  legendMarker: "square",
  gridStyle: "solid",
  seriesFill: "flat",
  outlineWidth: 0,
  outlineColor: "var(--ui-border)",
  donutThickness: 24,
  lineWidth: 2.5,
  comparisonLineWidth: 1.75,
  font: "ui-monospace, monospace",
};

beforeEach(() => {
  stubChartCss();
  clearChartColorCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  clearChartColorCache();
});

describe("the chart atom as the chart reads it", () => {
  it("is the look before the atom when the page defines no chart variable (fails when an unset length reads as 0)", () => {
    expect(readChartAtom()).toEqual(TODAY);
  });

  it("reads each variable into its own field (fails when a field reads another's variable or keeps today's value)", () => {
    chartVariables({
      "--dms-chart-bar-radius": "12px",
      "--dms-chart-marker-shape": "circle",
      "--dms-chart-grid-style": "dashed",
      "--dms-chart-series-fill": "outlined",
      "--dms-chart-outline-width": "1px",
      "--dms-chart-donut-thickness": "40",
      "--dms-chart-line-width": "3.5px",
      "--dms-chart-comparison-line-width": "2.5px",
      "--dms-chart-font": "Inter,sans-serif",
      "--ui-border": "rgb(1,2,3)",
    });
    expect(readChartAtom()).toEqual({
      barRadius: 12,
      legendMarker: "circle",
      gridStyle: "dashed",
      seriesFill: "outlined",
      outlineWidth: 1,
      outlineColor: "rgb(1,2,3)",
      donutThickness: 40,
      lineWidth: 3.5,
      comparisonLineWidth: 2.5,
      font: "Inter,sans-serif",
    });
  });

  it.each(["wavy", "", "constructor", "toString", "__proto__"])(
    "keeps the first choice for the keyword %j (fails when the table is read without hasOwn)",
    (keyword) => {
      chartVariables({
        "--dms-chart-grid-style": keyword,
        "--dms-chart-series-fill": keyword,
        "--dms-chart-marker-shape": keyword,
      });
      expect(readChartAtom()).toMatchObject({
        gridStyle: "solid",
        seriesFill: "flat",
        legendMarker: "square",
      });
    },
  );

  it.each([
    ["legendMarker", "--dms-chart-marker-shape", "legendMarker"],
    ["grid", "--dms-chart-grid-style", "gridStyle"],
    ["seriesFill", "--dms-chart-series-fill", "seriesFill"],
  ] as const)(
    "reads each %s choice of the design system's list as itself (fails when the reader restates the list, so a choice added there reads as the first)",
    (key, variable, field) => {
      for (const choice of SETTING_CHOICES[key]) {
        clearChartColorCache();
        document.head.innerHTML = "";
        chartVariables({ [variable]: choice });
        expect(readChartAtom()[field]).toBe(choice);
      }
    },
  );

  it("keeps today's value for a variable that holds no length or number (fails when it reads as 0, which draws invisible lines, or as NaN)", () => {
    chartVariables({
      "--dms-chart-bar-radius": "auto",
      "--dms-chart-donut-thickness": "thick",
      "--dms-chart-line-width": "wide",
    });
    expect(readChartAtom()).toMatchObject({
      barRadius: 4,
      donutThickness: 24,
      lineWidth: 2.5,
    });
  });

  it("draws in the label font until the atom names another (fails when --font-label is not the fallback)", () => {
    chartVariables({ "--font-label": "Geist Mono,monospace" });
    expect(readChartAtom().font).toBe("Geist Mono,monospace");
    clearChartColorCache();
    chartVariables({ "--dms-chart-font": "Inter,sans-serif" });
    expect(readChartAtom().font).toBe("Inter,sans-serif");
  });

  it("reads the design surface's variables, not the root's (fails when the probe sits in body)", () => {
    chartVariables({ "--dms-chart-bar-radius": "2px" });
    addChartRule(
      "[data-dms-component-card-body] { --dms-chart-bar-radius: 9px; --dms-chart-grid-style: none; }",
    );
    document.body.innerHTML = "<div data-dms-component-card-body></div>";
    expect(readChartAtom()).toMatchObject({
      barRadius: 9,
      gridStyle: "none",
    });
  });

  it("reads a changed variable once the cache is cleared (fails when the read is cached for good)", () => {
    const rule = chartVariables({ "--dms-chart-bar-radius": "2px" });
    expect(readChartAtom().barRadius).toBe(2);
    rule.textContent = ":root { --dms-chart-bar-radius: 8px; }";
    expect(readChartAtom().barRadius).toBe(2);
    clearChartColorCache();
    expect(readChartAtom().barRadius).toBe(8);
  });
});
