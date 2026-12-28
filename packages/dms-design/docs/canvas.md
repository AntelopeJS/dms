---
title: "The canvas"
description: "The canvas atom: the backdrop choice for the layer drawn on the ground behind the pages, the variables it compiles to, the gradient tokens that pin the stops and the bound of two layers."
mode: reference
---

`canvas` is the ground behind the pages of the dashboard: the slate colour `--ui-bg-muted` and, over it, one image that stays fixed while the page scrolls. It is tuned as a whole, under `*`, and takes one named choice. The first value is the look of the DMS default, so a design system that sets none renders the same as the default.

| Setting | Values |
| --- | --- |
| `backdrop` | `glow`, `none`, `wash`, `aurora` |

A choice compiles to CSS variables, never to a rule: it adds no rule to `css`, no `ui` config and no marker. The dashboard's canvas reads one variable, `--dms-canvas-layer`, as its `background-image`. The choice sets it, in the `light` and the `dark` blocks:

| `backdrop` | `--dms-canvas-layer` |
| --- | --- |
| `glow` | `var(--dms-canvas-glow)`: `none` in light, a glow of the primary color from the top right corner in dark |
| `none` | `none` |
| `wash` | `linear-gradient(to bottom, var(--dms-canvas-gradient-1))` |
| `aurora` | `radial-gradient(60% 60% at 0% 0%, var(--dms-canvas-gradient-1)), radial-gradient(60% 60% at 100% 100%, var(--dms-canvas-gradient-2))` |

A backdrop is at most two layers, by construction: no value of the choice, and no token, adds a third. The variables read the page's colours, so a `.dark` set on a part of the page resolves them again from that part's colours. They hold in `resolved` and in `increasedContrast` as values, with no `var()` left. They need the DMS layer: `compileDesign(sources)` without it declares none of them.

## The stop lists

`--dms-canvas-gradient-1` and `--dms-canvas-gradient-2` are stop lists: colours with their positions, with no shape around them, which the layer above wraps in `linear-gradient()` or `radial-gradient()`. The DMS default gives each a faint tint that fades to transparent at 70 percent:

| Variable | Light | Dark |
| --- | --- | --- |
| `--dms-canvas-gradient-1` | the primary 500 at 8 percent | the primary 400 at 5.5 percent |
| `--dms-canvas-gradient-2` | the secondary 500 at 6 percent | the secondary 400 at 5.5 percent |

`--dms-canvas-glow` is `none` in light and, in dark, `radial-gradient(900px 600px at 85% -10%, var(--dms-canvas-gradient-1))`, which is the glow the dashboard drew before the atom existed once the variable is substituted.

## Pin the stops with a token

A `gradient` token of the variable's path pins it, and wins over the DMS default in light, in dark and in `resolved`: `dms.canvas.gradient-1` pins `--dms-canvas-gradient-1`, and `dms.canvas.gradient-2` pins `--dms-canvas-gradient-2`. The token's `$value` is its stops, 2 to 8 of them, each a colour and a position from 0 to 1. A token that sets the first one changes the dark `glow` as well, since the glow reads it.

```json
{
  "dms": {
    "canvas": {
      "gradient-1": {
        "$type": "gradient",
        "$value": [
          { "color": { "colorSpace": "srgb", "components": [0.486, 0.227, 0.929], "alpha": 0.12 }, "position": 0 },
          { "color": { "colorSpace": "srgb", "components": [0.486, 0.227, 0.929], "alpha": 0 }, "position": 0.7 }
        ]
      }
    }
  }
}
```

That token compiles to `rgb(124 58 237 / 0.12) 0%, rgb(124 58 237 / 0) 70%`, and `resolved` gives the same list with sRGB colours. The variables are not in the contract the DMS gives agents and sketches. A design system that wants them there flags the token with `public`.

```json
{
  "components": {
    "canvas": { "*": { "backdrop": "aurora" } }
  }
}
```

[Tokens](../README.md#tokens) in the package README describes the `gradient` type.

## Contrast against the canvas

A card, a sidebar and a header that let the canvas through sit on whatever it shows there, so text on them is measured on the worst case, not on `--ui-bg`.

The canvas can show its colour, `--ui-bg-muted`, and every combination of one colour or none from each layer of `--dms-canvas-layer`. The colours of a layer are its stops and seven samples between each two of them. A colour is composited over what lies under it in paint order: the last layer first, the first layer on top. Two layers of eight stops make 3,364 colours at most. A surface shows itself when it is opaque. Otherwise it shows the surface composited over each of those colours, and the text must read at 4.5:1 on all of them.

- The compiler reads a translucent fill, such as an accent fill with an alpha, as the fill composited over the card surface, `--dms-surface-card`, over each colour of the canvas. The ink is the first of the entry's `inks` that reaches 4.5:1 on every result, else black or white by the better worst ratio. When the card surface, the canvas colour or its layer cannot be read, as in a compile without the DMS layer, the fill is an issue that asks for a token of the ink.
- **Health** measures the role, muted and dimmed text on `--ui-bg`, on the canvas itself in every colour its layer shows, where page titles and a header with no fill sit, on the card over the canvas and, when the design gives the header a fill, on the header over the canvas. It measures the sidebar's text on `--dms-surface-sidebar` over the canvas, and the same texts on a translucent menu or popover over any content (see below). A finding names the lowest ratio and the colour that gives it.
- The package exports the readers from the root and from `@antelopejs/dms-design/css-image`: `canvasColours` and `surfaceColours` over colours, `canvasTexts` and `surfaceTextsOverCanvas` over a record of resolved values, and `floatingSurfaceColours` and `floatingSurfaceTexts` for a surface over any content. The three `Texts` readers return `#rrggbb` text, and the three `Colours` ones return colours. `canvasColours` and the `Texts` readers return `undefined` when a value cannot be read.

## Contrast over any content

A menu or a popover floats over whatever the page shows, not over the canvas, so the canvas colours do not bound what lies behind it. A translucent surface over content of any colour shows between its composite over black and its composite over white, and every colour in between is possible. A text whose luminance falls between those two composites can meet content that makes the backdrop match it, at 1:1, so measuring the two composites alone is not enough.

`floatingSurfaceColours(surface, text)` returns the surface itself when it is opaque. Otherwise it returns the composite over black, the composite over white and, when the text's luminance lies between them, the composite over the grey that gives the text's own luminance. `floatingSurfaceTexts(values, surface, text)` reads the same from the resolved values, with the surface and the text as variable names, and returns `#rrggbb` text, or `undefined` when either cannot be read. **Health** reads them for `--dms-surface-popover`, once per text it measures.

The popover keeps a larger share of its colour than a card for that reason: `frosted` keeps 98% and `glass` 97%, which keeps every text of the DMS default at 4.5:1 or more over any content. A design system whose dimmed or role text has less margin on the page colour than the DMS default's can pin a more opaque `dms.surface.popover`.
