---
title: "Glass and gradients"
description: "The backdrop blurs and the gradient images of the DMS default as formulas, what each paints and the token that pins it, so a glass or a gradient look comes only from a design system."
mode: reference
---

The dashboard blurs what lies behind a veil or a floating bar, and fills a few surfaces with a gradient. It never writes a blur step or a gradient class for it: a surface reads a variable of the design system, as `backdrop-blur-(--dms-blur-veil)` or `bg-(image:--dms-wash-primary-image)`. The [design-system lint](../../dms-eslint-plugin/README.md) refuses `backdrop-blur`, `backdrop-blur-<step>`, `backdrop-blur-[...]`, `bg-linear-*`, `bg-radial*`, `bg-conic*`, `bg-gradient-to-*`, `bg-[...gradient(...)]` and the stops `from-*`, `via-*` and `to-*` in a class, so a design system that sets these variables, or none, restyles every surface that takes them.

Each variable is a DMS formula. A blur is a length, so a `dimension` token of its path replaces it, as `dms.blur-veil` replaces `--dms-blur-veil`. An image is a whole CSS image, which no token type holds: a `gradient` token compiles to a stop list. The images read `var(--ui-*)` and `var(--dms-*)`, so a design system repaints them through the roles and the DMS tints, and each mode paints its own colors; they sit in the `light` and the `dark` block for it, and a `.dark` set on a part of the page resolves them again from that part's colors. Gradients interpolate in `oklab`, as Tailwind writes `bg-linear-*`.

## Blurs

A blur is the radius of `backdrop-filter: blur()`. The three values are Tailwind's `xs`, `sm` and `md` steps, in the `base` block.

| Variable | Token | Default | Blurs |
| --- | --- | --- | --- |
| `--dms-blur-veil` | `dms.blur-veil` | `4px` | A veil that covers content: the backdrop of a modal, a slideover or a drawer, the overlay of an image that uploads or failed, the veil of a hidden block in a role preview |
| `--dms-blur-chrome` | `dms.blur-chrome` | `8px` | Chips, buttons and bars that float over content: the chips on an image, the sticky footer of a form, the pin tray, the overlay of a mockup that reconnects |
| `--dms-blur-badge` | `dms.blur-badge` | `12px` | The permission badge over a veiled block |

A surface that needs no blur sets none. A veil that draws no blur in one state, such as the partial veil of a role preview, is a different state of its component and never a blur reset by a class.

## Images

### Washes

| Variable | Paints |
| --- | --- |
| `--dms-wash-neutral-image`, `--dms-wash-primary-image`, `--dms-wash-secondary-image`, `--dms-wash-success-image`, `--dms-wash-warning-image`, `--dms-wash-error-image`, `--dms-wash-info-image` | A tinted card and a permission badge: the tone's tint laid over the surface, from top to bottom |
| `--dms-notice-warning-image`, `--dms-notice-info-image`, `--dms-notice-primary-image`, `--dms-notice-success-image`, `--dms-notice-error-image` | A notice banner: the role at 10 % fading to transparent at 70 %, at 100 deg |
| `--dms-row-current-image` | The current row of a list: the accent tint fading to transparent at 60 % |
| `--dms-selection-bar-image`, `--dms-selection-bar-archived-image` | The bar of a table's selection, and the same bar over archived rows |
| `--dms-workspace-mark-image` | The mark of a workspace in the mockup viewer: the primary 500 to the primary 600, to the bottom right |
| `--dms-avatar-image` | The avatar of a user without a picture: the primary 400 to the secondary 400, at 135 deg |
| `--dms-loading-sweep-image` | The sweep that crosses the assistant's loading answer, in the assistant's role |
| `--dms-stage-glow-image` | The glow behind the brand of an empty page: the primary 400 at 10 % fading to transparent in dark, none in light |
| `--dms-media-scrim-image` | The scrim at the foot of a photo or a video that a caption sits on: `--color-media-overlay` at 75 % fading to transparent toward the top, to the top, the same in light and dark since a picture is |

### Patterns

| Variable | Paints |
| --- | --- |
| `--dms-veil-hidden-image` | The stripes of the veil over a block hidden in a role preview |
| `--dms-veil-partial-image` | The warning stripes over a block a role reaches in part |
| `--dms-hatch-image` | The hatch of a hatched empty state |
| `--dms-sketch-image` | The warning hatch behind a framed sketch in the mockup viewer |
| `--dms-comparison-key-image` | The dashed key of the comparison period in the period selector |
| `--dms-dot-grid-image` | The dots behind a mockup's thumbnail |
| `--dms-checkerboard-image` | The checkerboard behind an image that may be transparent: `--ui-bg-muted` and transparent squares, a conic gradient that follows the color mode. `--dms-checkerboard-size` (20px) is its tile, two squares by two, so the `dms-checkerboard` class draws both and `bg-(image:--dms-checkerboard-image) bg-size-(--dms-checkerboard-size)` is the same by hand |
| `--dms-skeleton-image` | The line of a skeleton that stands for text |

The chart atom's `--dms-chart-fill-image` and `--dms-chart-secondary-fill-image` are images too, set by its `seriesFill` choice, in [the chart](chart.md).
