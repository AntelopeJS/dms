---
title: "Design-system lint scales"
description: The steps of each scale that the design-system lint measures against, with their sizes, and the step it names for a value between two of them.
mode: reference
---

The rules measure a class and a declaration on the same scales, and name the closest step.

| Scale          | Steps                                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Text           | `text-3xs` 10 px, `text-2xs` 11 px, `text-xs` 12 px, `text-md` 13 px, `text-sm` 14 px, `text-base` 16 px, then Tailwind's `text-lg` and up |
| Weight         | `font-normal` 400, `font-medium` 500, `font-semibold` 600                                                                              |
| Line height    | `leading-none` to `leading-loose`, or a spacing step such as `leading-5` (20 px) for a length                                          |
| Letter spacing | `tracking-tighter` to `tracking-widest`                                                                                                |
| Radius         | `rounded-xs` 2.67 px, `rounded-sm` 5.33 px, `rounded-md` 8 px, `rounded-lg` 10.67 px, `rounded-xl` 16 px, `rounded-2xl` 21.33 px, `rounded-3xl` 32 px, at the DMS's `--ui-radius`, and `rounded-pill` for the pill |
| Shadow         | `shadow-xs` to `shadow-lg`, `shadow-halo-sm`, `shadow-halo`, `shadow-halo-lg`, `shadow-halo-xl`, `shadow-glow`, `shadow-edge`, `shadow-edge-end`, `shadow-(--dms-shadow-card)`, `shadow-(--dms-shadow-pop)`, and the shadows a design system's choices set, `shadow-(--dms-card-shadow)`, `shadow-(--dms-control-shadow)`, `shadow-(--dms-control-shadow-flat)` and `shadow-(--dms-control-shadow-tile)`; a halo is also a ring |
| Spacing        | `--spacing` (0.25 rem, 4 px) times a multiple of 0.25: `p-1.75` 7 px, `p-4` 16 px, `p-px` 1 px, `p-0`                                  |
| Border width   | `border-thin` 1 px and `border-thick` 2 px, with the side and divide forms; `--border-width-thin` and `--border-width-thick`            |
| Font role      | `font-label` for labels, IDs, counts and metadata, `font-data` for values and amounts; `font-mono` is the code font                    |

A value goes to the closest step. Halfway between two steps, it goes to the one the DMS uses most: 12.5 px to `text-xs`, 13.5 px to `text-sm`, a weight of 550 to `font-semibold`. Messages give sizes in px at the default interface density. The steps are in rem, so they follow the density setting. A text size in `em` or `%` follows its box and passes. A `calc()` of px, pt and rem lengths is measured as the length it gives. A text size under 9.5 px takes no closest step: its message names the smallest one, `text-3xs`, and the type scale tokens of `design/`. A size in another function or another unit names the scale and those tokens.
