---
title: "Design presets"
description: "The six design systems the DMS ships as starting points, Clean, Editorial, Glass, Pastel, Terminal and Aurora: what a preset is, what each one sets, what applying one keeps and the checks each passes."
mode: reference
---

A preset is a design system the DMS ships as a starting point. Each lives in `presets/<id>/` of this package, a design folder in the layout the builder writes: `theme.json`, the resolver `tokens/design.resolver.json`, and the token files `base`, `light` and `dark`. It lies over the [DMS default](../README.md#the-dms-default) and holds only its differences from it. Its resolver is the builder's own, so the builder edits a project that applied it like any other.

```ts
import {
  compileDesign,
  DESIGN_PRESETS,
  designPresetDirectory,
  dmsDefaultDesign,
  readDesign,
} from "@antelopejs/dms-design";

const dms = dmsDefaultDesign();
const preset = readDesign(designPresetDirectory("editorial"));
if (preset === undefined) throw new Error("no theme.json");
const compiled = compileDesign([...dms.sources, preset], dms);
```

`DESIGN_PRESETS` lists the ids in the order the Design system panel offers them: `clean`, `editorial`, `glass`, `pastel`, `terminal`, `aurora`. `DesignPreset` is their type.

## The six looks

| Preset | Look |
| --- | --- |
| `clean` | The DMS default in blue, a little rounder, with dashed grid lines and round legend markers. Both modes. |
| `editorial` | A cream page with warm white cards, serif headings and figures, a dark green sidebar with terracotta for the active item, square bars, thin borders and no shadow. Both modes. |
| `glass` | A pale canvas washed with blue and lavender in one corner and aqua and pink in the other (deep blue, violet, teal and plum in dark), translucent blurred cards, sidebar, header and menus, a white hairline and a white highlight on the top edge of each card, 24 px cards, a floating sidebar, pill buttons and badges, sentence-case labels in Geist, a blue primary button with a soft glow, blue, violet and rose first in the charts, a diffuse shadow. Both modes. |
| `pastel` | A lavender canvas with white cards, 24 px cards without a border but with a violet diffuse shadow, circle icon wells, pill buttons and badges, a floating sidebar, rounded gradient bars. Both modes. |
| `terminal` | Dark only, Geist Mono in every role, square corners and icon wells, no shadow, a lime accent, hatched square series and dashed grid lines. |
| `aurora` | Dark only, a deep indigo page under a violet and amber aurora, cards, floating sidebar, header and menus translucent and blurred, hairline borders in white, a violet diffuse shadow, a primary button with a glowing violet and fuchsia gradient, gradient bars. |

## What each one sets

| Preset | Roles | Components | Tokens |
| --- | --- | --- | --- |
| `clean` | primary `blue`, secondary `indigo` | `card` radius `lg`; `chart` `legendMarker` `circle`, `grid` `dashed` | `ui.radius` 0.5rem; a blue-led `dms.data` palette |
| `editorial` | primary `emerald`, secondary `orange`, neutral `stone` | `card` radius `md`; `chart` `barRadius` `none`, `labelFont` `data`; `surface` `cardShadow` and `controlShadow` `none` | `ui.radius` 0.25rem; `font.heading` and `font.data` Georgia; the cream and warm surfaces; `dms.sidebar.*` on emerald 950 in both modes; terracotta and green first in `dms.data`, which the chart colors alias |
| `glass` | primary `blue`, secondary `violet`, neutral `slate` | `card` radius `xl`; `button` radius `full`, `primaryFill` `glow`; `label` `case` `none`, `tracking` `normal`; `badge` radius `full`; `sidebar` `layout` `floating`; `nav` `active` `tinted`; `chart` `barRadius` `md`, `legendMarker` `circle`; `canvas` `backdrop` `aurora`; `surface` `border` `none`, `translucency` `glass`, `blur` `xl`, `cardShadow` `diffuse`, `controlShadow` `none` | `ui.radius` 0.5rem; `font.label` Geist; white `ui.bg` and pale `ui.bg-muted` in light, slate blue ones in dark, with the text steps and the sidebar, field and muted surfaces to match; navy (light) or white (dark) hairlines for `ui.border`; `dms.shadow-diffuse` a 1 px white ring, an inset white line on the top edge and a soft drop; `dms.canvas.gradient-1` blue then lavender and `gradient-2` aqua then pink, each fading out; `dms.accent-fill` blue 600, `dms.accent-fill-hover` blue 700 and `dms.accent-gradient` from one to the other; darker `ui.secondary` in light and lighter role texts in dark; blue, violet and rose first in `dms.data`, which the chart colors alias |
| `pastel` | primary `violet`, secondary `pink` | `card` radius `xl`; `button` and `badge` radius `full`; `sidebar` `layout` `floating`; `nav` `active` `tinted`; `chart` `barRadius` `full`, `legendMarker` `circle`, `seriesFill` `gradient`; `iconWell` `corners` `circle`; `surface` `border` `none`, `cardShadow` and `controlShadow` `diffuse` | `ui.radius` 0.5rem, so the cards are 24 px; violet surfaces in light, a deep violet canvas in dark |
| `terminal` | primary `lime`, secondary `cyan`, neutral `zinc`; `colorModes` `["dark"]` | `card` radius `none`; `label` `case` `uppercase`, `tracking` `widest`; `nav` `active` `solid`; `chart` `seriesFill` `hatched`, `legendMarker` `square`, `barRadius` `none`, `grid` `dashed`; `iconWell` `corners` `square`; `surface` `cardShadow` and `controlShadow` `none` | `ui.radius` 0rem and `radius.pill` 0px; `font.sans`, `font.heading`, `font.data` and `font.label` Geist Mono; near-black zinc surfaces |
| `aurora` | primary `violet`, secondary `amber`, neutral `slate`; `colorModes` `["dark"]` | `card` radius `xl`; `sidebar` `layout` `floating`; `nav` `active` `tinted`; `button` `primaryFill` `glow`; `chart` `seriesFill` `gradient`, `barRadius` `md`; `canvas` `backdrop` `aurora`; `surface` `translucency` `glass`, `blur` `lg`, `cardShadow` `diffuse`, `controlShadow` `none` | deep indigo `ui.bg` and `ui.bg-muted`; white borders at 10, 6 and 18 percent; slate text steps; `dms.canvas.gradient-1` violet and `gradient-2` amber, each fading out; `dms.accent-gradient` from violet 400 to fuchsia 400 |

A preset sets only what `design_update` writes: the `resolver`, `colorModes`, `roles`, `inputRoles` and `components` fields of `theme.json`, and tokens. It sets no brand, no vision and no vendor data.

A preset sets the card border, the shadows of cards and controls and the corners of icon wells only where its look differs from the DMS default's, which are thin borders, soft shadows and rounded wells. `clean` keeps all three, and `editorial` keeps the thin borders. `glass` draws no border and puts its white hairline in the card shadow, so `ui.border` stays a divider the rows of a table or a list can show. The [icon wells and surfaces](icon-wells-and-surfaces.md) page lists the choices.

## Applying a preset

Applying a preset to a design system keeps its brand name, its logos and its vision, and replaces the rest: the roles, the input roles, the color modes, the atom settings and the three token files. The system then holds the preset's values, and the project edits them as it would its own.

## Fonts

A preset names only fonts that need no download. Its stacks name Geist and Geist Mono, which the DMS ships, or a device font of `DEVICE_FONT_FAMILIES`, and end in their generic family. A [hosted font](../README.md#hosted-fonts) would make every apply download its files.

## Contrast

Every preset reads at AA, 4.5:1, in each mode it supports, at normal and at increased contrast:

- The Health panel's contrast findings are empty: each role's label on its fill, each role's text, the sidebar's text, muted text, dimmed text and active item.
- Each text step reads at 4.5:1 on the page, the card, the canvas, in every colour its layer shows, and the bands of a card. A translucent card or header is measured on its worst case over the canvas, as [contrast against the canvas](canvas.md#contrast-against-the-canvas) describes, so `aurora` keeps its aurora soft, at most about two fifths of the violet and a quarter of the amber, and `glass` keeps each corner of its canvas at 70 to 80 percent in light and 60 percent in dark. Role text, such as the breadcrumb of the header, is measured there too, so `editorial` and `glass` take a darker secondary text in light, and `glass` lighter role texts in dark.
- Each `dms.data` color is at least 3:1 on the page and on the card.

A preset's resolver declares no `contrast` modifier, so a text or border token a preset sets keeps its value at increased contrast. The tokens it leaves alone still take the DMS default's higher-contrast steps.
