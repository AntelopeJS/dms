---
title: "The sidebar and the nav"
description: "The sidebar's layout and color scheme and the active menu item's style: the choices a design system makes, the variables they compile to and the token that pins each one."
mode: reference
---

`sidebar` is the sidebar of the dashboard and `nav` is its menu item, which draws in the sidebar and in the page. Both are tuned as a whole, under `*`. Each takes one named choice, and the first value of its list is the look of the DMS default, so a design system that sets none renders the same as the default.

| Atom | Setting | Values |
| --- | --- | --- |
| `sidebar` | `layout` | `flush`, `floating` |
| `nav` | `active` | `tinted`, `solid`, `outline` |

A choice compiles to CSS variables, never to a rule: it adds no rule to `css`, no `ui` config and no marker. The variables are DMS formulas, so a token of the variable's path pins one and wins over the choice, as `dms.sidebar.inset` pins `--dms-sidebar-inset`. They hold in `resolved` and in `increasedContrast` as values, so a mockup frame drawn under another design system reads them. They need the DMS layer: `compileDesign(sources)` without it declares none of them.

`sidebar.layout` sets how the panel sits in the window:

| Layout | `--dms-sidebar-inset` | `--dms-sidebar-radius` | `--dms-sidebar-frame` |
| --- | --- | --- | --- |
| `flush` | `0px` | `0px` | `0px` |
| `floating` | `calc(var(--spacing, 0.25rem) * 2)` | `var(--radius-lg)` | `var(--border-width-thin)` |

`--dms-sidebar-inset` is the gap between the panel and the window edges, and `--dms-sidebar-radius` is the radius of its corners. `--dms-sidebar-frame` is the width of its border on the start, top and bottom sides. The end side always has its border. The inset follows the density: the fallback is `--spacing` at its default, so it also resolves when no token declares `--spacing`.

`nav.active` sets the style of the active menu item. It draws in three places, and each gets its own variables: the vertical menu in the page, the vertical menu in the sidebar and the horizontal menu. The page's, `--dms-nav-active-bg`, `--dms-nav-active-bg-hover`, `--dms-nav-active-text` and `--dms-nav-active-border`, read the page's colors. The sidebar's, `--dms-sidebar-nav-active-bg`, `--dms-sidebar-nav-active-bg-hover`, `--dms-sidebar-nav-active-text` and `--dms-sidebar-nav-active-border`, read the sidebar's colors. A CSS variable declared on `:root` resolves there, so the dashboard maps the page's variables to the sidebar's inside the sidebar, and the sidebar's own colors drive the same style. The horizontal menu is a bar in the page and has no sidebar variant. Its variables, `--dms-nav-bar-active-bg`, `--dms-nav-bar-active-bg-hover`, `--dms-nav-bar-active-text`, `--dms-nav-bar-active-icon`, `--dms-nav-bar-active-underline` and `--dms-nav-bar-active-border`, add the leading icon and the underline of the active item. `A` is the active color, `F` the fill and `I` the ink on it:

| Context | `A` | `F` | `I` |
| --- | --- | --- | --- |
| Page, Bar | `var(--ui-primary)` | `var(--dms-accent-fill)` | `var(--ui-on-primary)` |
| Sidebar | `var(--dms-sidebar-active)` | `var(--dms-sidebar-active-fill)` | `var(--dms-sidebar-on-active)` |

The page and the sidebar give the same four parts, by style:

| Style | `-bg` | `-bg-hover` | `-text` | `-border` |
| --- | --- | --- | --- | --- |
| `tinted` | `color-mix(in srgb, A 10%, transparent)` | `color-mix(in srgb, A 15%, transparent)` | `A` | `transparent` |
| `solid` | `F` | `F` | `I` | `transparent` |
| `outline` | `transparent` | `color-mix(in srgb, A 10%, transparent)` | `A` | `A` |

The bar gives six parts, and its `tinted` is what the horizontal menu has always drawn: an underline and a highlighted label, with no tint. `H` is `var(--ui-text-highlighted)` and `E` is `var(--ui-bg-elevated)`.

| Style | `-bg` | `-bg-hover` | `-text` | `-icon` | `-underline` | `-border` |
| --- | --- | --- | --- | --- | --- | --- |
| `tinted` | `transparent` | `E` | `H` | `A` | `A` | `transparent` |
| `solid` | `F` | `F` | `I` | `I` | `transparent` | `transparent` |
| `outline` | `transparent` | `E` | `A` | `A` | `transparent` | `A` |

The sidebar has a color scheme of its own. Each input is a DMS formula that follows the page's value, so the sidebar draws the page's colors until a token pins one. All are in the contract the DMS gives agents and sketches.

| Token | Variable | Follows |
| --- | --- | --- |
| `dms.sidebar.bg` | `--dms-sidebar-bg` | `--dms-bg-sidebar` |
| `dms.sidebar.surface` | `--dms-sidebar-surface` | `--ui-bg` |
| `dms.sidebar.field` | `--dms-sidebar-field` | `--dms-bg-field` |
| `dms.sidebar.text-highlighted` | `--dms-sidebar-text-highlighted` | `--ui-text-highlighted` |
| `dms.sidebar.text` | `--dms-sidebar-text` | `--ui-text` |
| `dms.sidebar.text-toned` | `--dms-sidebar-text-toned` | `--ui-text-toned` |
| `dms.sidebar.text-muted` | `--dms-sidebar-text-muted` | `--ui-text-muted` |
| `dms.sidebar.text-dimmed` | `--dms-sidebar-text-dimmed` | `--ui-text-dimmed` |
| `dms.sidebar.border` | `--dms-sidebar-border` | `--ui-border` |
| `dms.sidebar.hover` | `--dms-sidebar-hover` | `--ui-bg-elevated` |
| `dms.sidebar.active` | `--dms-sidebar-active` | `--ui-primary` |
| `dms.sidebar.active-fill` | `--dms-sidebar-active-fill` | `--dms-accent-fill` |
| `dms.sidebar.on-active` | `--dms-sidebar-on-active` | `--ui-on-primary` |

`--dms-sidebar-active` is the text and icon of the active item in the `tinted` and `outline` styles, with its tint and its outline. `--dms-sidebar-active-fill` is its fill in the `solid` style, and `--dms-sidebar-on-active` the text and icons on that fill. A design system that sets `dms.sidebar.active-fill` sets `dms.sidebar.on-active` with it, so the label reads at 4.5:1 or more. Inside the sidebar, the accented and muted borders and backgrounds (`--ui-border-accented`, `--ui-border-muted`, `--ui-bg-muted`, `--ui-bg-accented`) and the inverted colors keep the page's values: a dark sidebar draws a field's hover border, a kbd's border or a switch's track in the page's colors. `--dms-bg-sidebar` stays the background of the side panel, and the sidebar reads `--dms-sidebar-bg`.

The sidebar's brand shows the logo file of its own scheme, not the page's color mode. The compiler reads `--dms-sidebar-bg` in each scheme, as it does for contrast, and writes `--dms-sidebar-logo-dark-display` and `--dms-sidebar-logo-light-display`, `block` and `none`. White text reading at 4.5:1 or more on the background shows the dark file, else black text reading shows the light one, and a background neither reads on takes the better of the two. A dark sidebar on a light page shows the dark file, a light sidebar on a dark page the light one, and the DMS default shows what the page's color mode did. No token needed.

```json
{
  "components": {
    "sidebar": { "*": { "layout": "floating" } },
    "nav": { "*": { "active": "solid" } }
  }
}
```
