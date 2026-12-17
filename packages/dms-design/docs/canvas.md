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
