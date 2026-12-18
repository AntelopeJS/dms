---
title: "Icon wells and surfaces"
description: "The corners of the icon wells and the border and shadows of cards and controls: the choices a design system makes, the variables they compile to and the token that pins each one."
mode: reference
---

`iconWell` is the tinted tile behind an icon: the icon wells of the dashboard, the rank tiles and the icon chips of its lists, and the icon tile of the page header. `surface` is what a card and a control draw around themselves: a border and a shadow. Both are tuned as a whole, under `*`. Each key takes one named choice, and the first value of its list is the look of the DMS default, so a design system that sets none renders the same as the default.

| Atom | Setting | Values |
| --- | --- | --- |
| `iconWell` | `corners` | `rounded`, `circle`, `square` |
| `surface` | `border` | `thin`, `thick`, `none` |
| `surface` | `cardShadow` | `soft`, `none`, `hard`, `diffuse`, `glow` |
| `surface` | `controlShadow` | `soft`, `none`, `hard`, `diffuse`, `glow` |

A choice compiles to CSS variables, never to a rule: it adds no rule to `css`, no `ui` config and no marker. The variables are DMS formulas, so a token of the variable's path pins one and wins over the choice, as `dms.card-shadow` pins `--dms-card-shadow`. They hold in `resolved` and in `increasedContrast` as values, so a mockup frame drawn under another design system reads them. They need the DMS layer: `compileDesign(sources)` without it declares none of them.

`iconWell.corners` sets the corners of the wells. A well of 36 px and up, the `lg`, `xl` and `2xl` sizes, reads `--dms-icon-well-radius`. The smaller wells, from `2xs` to `md`, the rank tiles, the icon chips of the rows and the icon tile of the page header read `--dms-icon-well-radius-sm`.

| Corners | `--dms-icon-well-radius` | `--dms-icon-well-radius-sm` |
| --- | --- | --- |
| `rounded` | `var(--radius-lg)` | `var(--radius-md)` |
| `circle` | `calc(infinity * 1px)` | `calc(infinity * 1px)` |
| `square` | `0px` | `0px` |

`surface.border` sets the width of the border of a card, `--dms-card-border-width`:

| Border | `--dms-card-border-width` |
| --- | --- |
| `thin` | `var(--border-width-thin)` |
| `thick` | `var(--border-width-thick)` |
| `none` | `0px` |

A card reads the width as `border-(length:--dms-card-border-width)`, or `ring-(length:--dms-card-border-width)` when a ring draws its frame as on `UCard`, `UEmpty` and the toast, and its corners as `rounded-(--dms-radius-card)`: the cards of a grid and of the kanban board with its lanes, the filter chips of a table, the dashed tile that adds a module and the tiles of a list. A card that wrote `border-thin` or `rounded-lg` would keep its corners and its line under every design, so the `no-fixed-card-frame` rule of `@antelopejs/dms-eslint-plugin` reports it.

`surface.cardShadow` sets the shadow of a card, `--dms-card-shadow`:

| Style | `--dms-card-shadow` |
| --- | --- |
| `soft` | `var(--dms-shadow-card)` |
| `none` | `0 0 #0000` |
| `hard` | `var(--dms-shadow-hard)` |
| `diffuse` | `var(--dms-shadow-diffuse)` |
| `glow` | `var(--dms-shadow-glow)` |

`surface.controlShadow` sets the shadow of the controls. A control has three parts, each with a variable: the raised controls, the neutral outline buttons, the outline fields, the filter chips of a table, the check and radio cards and the active item of a segmented control, read `--dms-control-shadow`. Every other boxed button, the solid, soft and subtle ones and the outline ones of a color, reads `--dms-control-shadow-flat`. The active tile of the pill tabs, of the display switch of a table and the thumb of a slider read `--dms-control-shadow-tile`. Ghost and link buttons draw no shadow, and a solid button keeps the inset highlight of its fill.

| Style | `--dms-control-shadow` | `--dms-control-shadow-flat` | `--dms-control-shadow-tile` |
| --- | --- | --- | --- |
| `soft` | `var(--shadow-xs)` | `0 0 #0000` | `var(--shadow-sm)` |
| `none` | `0 0 #0000` | `0 0 #0000` | `0 0 #0000` |
| `hard` | `var(--dms-shadow-hard)` | `var(--dms-shadow-hard)` | `var(--dms-shadow-hard)` |
| `diffuse` | `var(--dms-shadow-diffuse)` | `var(--dms-shadow-diffuse)` | `var(--dms-shadow-diffuse)` |
| `glow` | `var(--dms-shadow-glow)` | `var(--dms-shadow-glow)` | `var(--dms-shadow-glow)` |

A shadow that casts nothing is `0 0 #0000`, never `none`. Tailwind composes a shadow class into one comma list with the ring and the inset highlights, and `none` in that list voids the whole `box-shadow`, so the ring and the highlight would vanish with it.

Three styles draw a shadow of their own. They are DMS formulas in the `light` and `dark` blocks, since they read the page's colors. Like the outputs, they stay out of the contract the DMS gives agents and sketches: a sketch draws a card or a control, never a style's shadow. A design system reshapes a style by declaring a DTCG `shadow` token of its path, and the cards and the controls that choose the style follow it.

| Token | Variable | Light | Dark |
| --- | --- | --- | --- |
| `dms.shadow-hard` | `--dms-shadow-hard` | `4px 4px 0 0 var(--ui-text-highlighted)` | the same |
| `dms.shadow-diffuse` | `--dms-shadow-diffuse` | `0 12px 32px -8px color-mix(in srgb, var(--ui-color-primary-600) 30%, transparent)` | the same with `--ui-color-primary-400` at 35% |
| `dms.shadow-glow` | `--dms-shadow-glow` | a 1 px ring in `--ui-color-primary-500` at 35% and a 24 px halo of it at 30% | the same with `--ui-color-primary-400` |

`soft` reads `dms.shadow-card`, the shadow of cards the DMS default declares as a token.

```json
{
  "components": {
    "iconWell": { "*": { "corners": "square" } },
    "surface": {
      "*": { "border": "thick", "cardShadow": "hard", "controlShadow": "hard" }
    }
  }
}
```
