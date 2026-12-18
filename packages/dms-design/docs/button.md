---
title: "The primary button's fill"
description: "The button atom's primaryFill choice: solid, gradient or glow, the variables it compiles to, the accent gradient token that pins the stops and how the compiler reads the label across them."
mode: reference
---

`button` takes one named choice besides its steps, `primaryFill`. It sets the fill of the primary solid button, the button of the accent fill (`color: primary` with `variant: solid`). Like the choices of the `chart`, it is a default of the whole atom, set under `*`: a role or a variant scope that names it is refused. The first value is the look of the DMS default, so a design system that sets none renders the same as the default.

| Setting | Values |
| --- | --- |
| `primaryFill` | `solid`, `gradient`, `glow` |

A choice compiles to CSS variables, never to a rule. The button's classes read the three variables, and a token of any of them wins over the choice:

| `primaryFill` | `--dms-accent-fill-image` | `--dms-accent-fill-hover-image` | `--dms-accent-fill-shadow` |
| --- | --- | --- | --- |
| `solid` | `none` | `var(--dms-accent-fill-image)` | `var(--dms-control-shadow-flat)` |
| `gradient` | `linear-gradient(135deg, var(--dms-accent-gradient))` | the gradient under a veil | `var(--dms-control-shadow-flat)` |
| `glow` | `linear-gradient(135deg, var(--dms-accent-gradient))` | the gradient under a veil | `var(--dms-control-shadow-flat), var(--dms-glow-accent)` |

`--dms-accent-fill-shadow` holds the whole shadow of the primary solid button, since an element has one `box-shadow` and the class that sets it last wins. It starts with the design system's flat control shadow, which every boxed button draws (none by default, a hard offset under `controlShadow: hard`), so `solid` renders as the button did before the choice existed, under every preset. `glow` adds the accent glow after it. The button draws the image over its `--dms-accent-fill` color.

`--dms-accent-fill-hover-image` is the image under the pointer and while the button is pressed. A gradient hides the fill color, so the color the flat button lightens under the pointer would change nothing under it. The veil is a second image layer over the gradient, one layer of `--color-on-media-overlay` at 18 percent, so the gradient reads lighter as the flat fill does. `solid` has no layer to lighten: its hover image is the image itself, `none` unless a token pins the image, and the button changes under the pointer by its fill color as before. A disabled button keeps its image.

## The accent gradient

`--dms-accent-gradient` is a stop list, colors and positions with no shape around them, which the image above wraps in `linear-gradient(135deg, ...)`. The DMS default gives it the accent fill at 0 percent and the secondary 400 at 100 percent: `var(--dms-accent-fill) 0%, var(--ui-color-secondary-400) 100%`. A `gradient` token of the path `dms.accent-gradient` pins it, in light, in dark and in `resolved`:

```json
{
  "dms": {
    "accent-gradient": {
      "$type": "gradient",
      "$value": [
        { "color": { "colorSpace": "srgb", "components": [0.486, 0.227, 0.929] }, "position": 0 },
        { "color": { "colorSpace": "srgb", "components": [0.961, 0.62, 0.043] }, "position": 1 }
      ]
    }
  }
}
```

`--dms-accent-gradient` is in the contract the DMS gives agents and sketches, as a stop list with no shape. A class reads the whole image, `bg-(image:--dms-accent-fill-image)`, since the design-system lint refuses a gradient class and a stop; the CSS of a sketch can wrap the stops itself, as `linear-gradient(135deg, var(--dms-accent-gradient))`. `--dms-accent-fill-image`, `--dms-accent-fill-hover-image` and `--dms-accent-fill-shadow` are not.

```json
{
  "components": {
    "button": { "*": { "primaryFill": "glow" } }
  }
}
```

## The label on the gradient

`--dms-accent-on-fill`, the ink of the primary button, is an `onColours` entry with an `image`: `var(--dms-accent-fill-image)`. When the image evaluates to `none`, the ink is chosen on the fill alone, as for any role. Otherwise the compiler reads the colors the label sits on: the fill, every stop color of every gradient in the image composited source over onto the fill, however translucent, and the colors each gradient shows between its stops. An ink must read at 4.5:1 on each of them, the worst case. The first of the entry's `inks` that does is written. When none does, the compiler writes `#000000` or `#ffffff`, whichever has the better worst ratio. That ratio can stay under 4.5:1, since a gradient from a light color to a dark one gives neither ink a way to read on both ends, and the compiler writes it all the same: the Health panel reports a primary label below AA, and a token of `--dms-accent-on-fill` pins the design system's own ink.

A contrast that reads at both stops can dip between them. Black on a gradient from `#ff0000` to `#00ff00` reads at 5.25 on the first stop and 15.3 on the second, and at 3.94 a little way between, where the color is a dull olive. The compiler samples each segment between two stops in 32 steps, as CSS interpolates it: premultiplied by alpha, in sRGB, unless the gradient names a space with `in`. It reads `in srgb`, `in srgb-linear`, `in oklab` and `in oklch`, the last with a `shorter`, `longer`, `increasing` or `decreasing` hue; a gradient in another space is an image the compiler cannot read. Two stops at the same position make a hard stop, which shows nothing between them.

An image the compiler cannot read, one with a layer that is not a `linear-`, `radial-` or `conic-gradient()` a stop whose color is not `#rrggbb` or `rgba()` once the variables are read, or an interpolation space the compiler does not evaluate, is an issue that names the variable and the image. Declare a token of the variable, the design system's own ink, to pin it. The image is read by `imageStopColours`, which the package exports with `fillSurfaces` and `compositeOver`: it reads `none` and any list of top-level gradients, skips each gradient's direction, size or interpolation space, and returns the colors of the stops, one list per layer. `fillSurfaces` returns the fill, the stops over it and then the colors between the stops.
