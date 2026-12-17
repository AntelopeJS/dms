---
title: "The chart"
description: "The chart atom: the seven choices a design system makes for bar corners, legend markers, grid, series fill, donut thickness, line width and label font, the variables they compile to and the token that pins each one."
mode: reference
---

`chart` is the look of every chart of the dashboard: the ApexCharts blocks, the sparkline and the meter. It is tuned as a whole, under `*`, and takes seven named choices. The first value of each list is the look of the DMS default, so a design system that sets none renders the same as the default.

| Setting | Values |
| --- | --- |
| `barRadius` | `default`, `none`, `xs`, `sm`, `md`, `lg`, `xl`, `2xl`, `full` |
| `legendMarker` | `square`, `circle` |
| `grid` | `solid`, `dashed`, `none` |
| `seriesFill` | `flat`, `gradient`, `outlined`, `hatched` |
| `donutThickness` | `regular`, `thin`, `thick` |
| `lineWidth` | `regular`, `thin`, `thick` |
| `labelFont` | `label`, `data` |

A choice compiles to CSS variables, never to a rule: it adds no rule to `css`, no `ui` config and no marker. The variables are DMS formulas, so a token of the variable's path pins one and wins over the choice, as `dms.chart.bar-radius` pins `--dms-chart-bar-radius`. They hold in `resolved` and in `increasedContrast` as values, so a mockup frame drawn under another design system reads them. They need the DMS layer: `compileDesign(sources)` without it declares none of them. The grid color stays `--dms-chart-grid`, a color variable of its own.

| Setting | Variable | Value |
| --- | --- | --- |
| `barRadius` | `--dms-chart-bar-radius` | `default`: `4px`, the corner the charts draw today whatever the design's `ui.radius`; `none`: `0`; `xs` to `xl`: `var(--radius-<step>)`; `2xl`: `calc(var(--ui-radius) * 4)`; `full`: `calc(infinity * 1px)` |
| `legendMarker` | `--dms-chart-marker-radius` | `square`: `var(--radius-xs)`; `circle`: `calc(infinity * 1px)` |
| `legendMarker` | `--dms-chart-marker-shape` | the value itself: the shape Apex draws its legend key in, which the radius alone leaves square |
| `grid` | `--dms-chart-grid-style` | the value itself |
| `seriesFill` | `--dms-chart-series-fill` | the value itself |
| `seriesFill` | `--dms-chart-outline-width` | `outlined`: `var(--border-width-thin)`; the others `0px` |
| `seriesFill` | `--dms-chart-fill-image` | the image of the first series of a chart drawn in CSS, the meter. `gradient`: `G`; the others `none` |
| `seriesFill` | `--dms-chart-secondary-fill-image` | the image of every later series. `gradient`: `G`; `hatched`: `H`; the others `none` |
| `donutThickness` | `--dms-chart-donut-thickness` | a unitless number, the percent of the radius: `regular` `24`, `thin` `14`, `thick` `40` |
| `lineWidth` | `--dms-chart-line-width` | `regular` `2.5px`, `thin` `1.5px`, `thick` `3.5px` |
| `lineWidth` | `--dms-chart-comparison-line-width` | `regular` `1.75px`, `thin` `1px`, `thick` `2.5px` |
| `lineWidth` | `--dms-chart-sparkline-width` | `regular` `2px`, `thin` `1.5px`, `thick` `3px` |
| `labelFont` | `--dms-chart-font` | `label`: `var(--font-label)`; `data`: `var(--font-data)` |

`G` is `linear-gradient(to left, transparent, color-mix(in srgb, var(--ui-bg) 40%, transparent))`. `H` is `repeating-linear-gradient(-45deg, transparent 0 2px, var(--ui-bg) 2px 4px)`.

`labelFont` defaults to `label` because the axes and data labels draw in `--font-label` today, and `--font-data` is the body font in the DMS default. `data` reads the font that `font.data` sets for KPI values and amounts.

The chart code reads the variables from CSS, so a design system scoped to a mockup's canvas card restyles the charts inside it. A property of one chart wins over the design system: `roundedCorners: false`, `showGrid: false`, `arcWidth`, and a `strokeWidth` on the chart or on a series.

```json
{
  "components": {
    "chart": {
      "*": { "barRadius": "full", "grid": "dashed", "seriesFill": "hatched" }
    }
  }
}
```
