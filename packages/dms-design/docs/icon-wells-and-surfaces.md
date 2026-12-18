---
title: "Icon wells and surfaces"
description: "The corners of the icon wells and the border, the shadows, the translucency and the backdrop blur of the surfaces: the choices a design system makes, the variables they compile to and the token that pins each one."
mode: reference
---

`iconWell` is the tinted tile behind an icon: the icon wells of the dashboard, the rank tiles and the icon chips of its lists, and the icon tile of the page header. `surface` is what a card and a control draw around themselves, a border and a shadow, and how much of the card, the sidebar, the header and the floating panels lets the canvas through, and blurs. Both are tuned as a whole, under `*`. Each key takes one named choice, and the first value of its list is the look of the DMS default, so a design system that sets none renders the same as the default.

| Atom | Setting | Values |
| --- | --- | --- |
| `iconWell` | `corners` | `rounded`, `circle`, `square` |
| `surface` | `border` | `thin`, `thick`, `none` |
| `surface` | `cardShadow` | `soft`, `none`, `hard`, `diffuse`, `glow` |
| `surface` | `controlShadow` | `soft`, `none`, `hard`, `diffuse`, `glow` |
| `surface` | `translucency` | `opaque`, `frosted`, `glass` |
| `surface` | `blur` | `none`, `sm`, `md`, `lg`, `xl` |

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

## Translucency and blur

`surface.translucency` sets how much of its own colour each surface keeps, and `surface.blur` how much of what lies behind it is blurred. The two are independent: a design system can blur an opaque card, or let a translucent one show the canvas sharp. `opaque`, the first value, is today's look. A surface mixes its colour with `transparent` in sRGB, so the share is its alpha:

| Variable | What reads it | `opaque` | `frosted` | `glass` |
| --- | --- | --- | --- | --- |
| `--dms-surface-card` | cards, the lists and panels that match a card | `var(--ui-bg)` | `--ui-bg` at 80% | `--ui-bg` at 60% |
| `--dms-surface-sidebar` | the sidebar | `var(--dms-sidebar-bg)` | `--dms-sidebar-bg` at 80% | `--dms-sidebar-bg` at 60% |
| `--dms-surface-header` | the navbar of the dashboard | `transparent` | `--ui-bg` at 40% | `--ui-bg` at 25% |
| `--dms-surface-popover` | menus, popovers, select menus and the dropdown of the navigation | `var(--ui-bg)` | `--ui-bg` at 98% | `--ui-bg` at 97% |
| `--dms-surface-cover` | what hides the content that scrolls or runs under it: a pinned table column, a sticky heading of a feed, a node of a flow | `var(--dms-surface-card)` | `var(--ui-bg)` | `var(--ui-bg)` |

A floating panel keeps more of its colour than a card because it opens over content of any colour, not over the canvas: its text must keep AA over black, over white and over every colour between, as [contrast over content](canvas.md#contrast-over-any-content) describes. The DMS default's dimmed text, the weakest of its texts, needs 96% or more for that, so `frosted` and `glass` keep 98% and 97%.

The header draws no fill by default, and it holds a title and a few actions on a hairline, so it keeps less of its colour than a card: at 40% and 25% it reads as a pane of the canvas, where a card's 80% and 60% read as a sheet over it. Modals, drawers and toasts stay opaque. They sit over page content of any colour, which no contrast check can measure.

`--dms-surface-card` was already the surface of cards and in the contract the DMS gives agents. The others are not in it, as the outputs of the other choices are not.

A cover must hide what is behind it, so it is never translucent: the card itself while the surfaces are opaque, which keeps a token that pins the card pinning the covers, and the page colour whole with `frosted` or `glass`, where a token that pins `dms.surface-card` to an opaque colour no longer pins the covers, so pin `dms.surface-cover` to that colour too. A pinned cell paints it without a backdrop blur of its own, since a table would otherwise filter one layer per pinned cell.

A translucent surface shows what lies behind it, so the shell draws the canvas behind the sidebar as the pages draw it. Three variables hold that ground, which the shell reads: `--dms-surface-ground`, the colour, and `--dms-surface-ground-layer`, the image. While the surfaces are opaque they are `transparent` and `none`, so the shell draws nothing and the body's page colour shows, and no pixel moves. With `frosted` or `glass` they are `var(--ui-bg-muted)` and `var(--dms-canvas-layer)`, the colour and the layer of [the canvas](canvas.md). A third, `--dms-surface-page`, is the background of the page in a mockup's frame, which draws no canvas of its own: `var(--ui-bg)` while the surfaces are opaque, `transparent` otherwise, so the ground shows through.

`surface.blur` sets `--dms-surface-backdrop`, the `backdrop-filter` of the card, the sidebar, the header and the floating panels. The steps are the lengths of Tailwind's `sm` to `xl` blurs, written out because Tailwind declares a `--blur-*` variable only for a class that uses it:

| Blur | `--dms-surface-backdrop` |
| --- | --- |
| `none` | `none` |
| `sm` | `blur(8px)` |
| `md` | `blur(12px)` |
| `lg` | `blur(16px)` |
| `xl` | `blur(24px)` |

The first step is `none`, never `blur(0)`. An element with any other backdrop filter becomes a stacking context and the containing block of its fixed descendants, which moves pixels, so the dashboard reads the variable through one `dms-surface-backdrop` utility and a design system that blurs nothing leaves every element as it was.

A token of a variable's path pins it, and the colour tokens `dms.surface.card`, `dms.surface.sidebar`, `dms.surface.header` and `dms.surface.popover` win over the choice. The compiler and the Health panel measure a translucent card, sidebar and header on the worst case of them over the canvas, as [contrast against the canvas](canvas.md#contrast-against-the-canvas) describes. The Health panel measures a translucent popover over content of any colour, which [contrast over any content](canvas.md#contrast-over-any-content) describes.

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

A dark glass look sets the translucency and a blur, over an `aurora` canvas:

```json
{
  "components": {
    "canvas": { "*": { "backdrop": "aurora" } },
    "surface": { "*": { "translucency": "glass", "blur": "lg" } }
  }
}
```
