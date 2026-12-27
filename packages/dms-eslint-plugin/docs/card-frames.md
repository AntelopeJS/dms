---
title: "Design-system lint card frames"
description: What the no-fixed-card-frame rule reads as a card, which radius and border width classes and declarations it reports, the class or variable its message names, and what passes.
mode: reference
---

`dms/no-fixed-card-frame` reports a fixed corner radius or border width on a card. A design system themes the corners of its cards, `--dms-radius-card` (the `dms.radius-card` token, **Shape** in the editor), and their border width, `--dms-card-border-width`, which `surface.border` of its [surface atom](https://dms.antelopejs.com/docs/design-system/theme-settings#icon-wells-borders-and-shadows) sets to `thin`, `thick` or `none`. A card that writes `rounded-lg` or `border-thin` draws the same corners and the same line under every design, so a design with square cards or `surface.border: "thick"` leaves it unchanged.

## Marks

A string marks a card by an unconditional class, one with no variant prefix (an important mark is fine):

- `dms-card`, a class that reads `--dms-radius-card` (`rounded-(--dms-radius-card)`, `rounded-[var(--dms-radius-card)]`) or a border or ring class that reads `--dms-card-border-width`. These always mark a card.
- `bg-(--dms-surface-card)`, the card surface. It marks a card when the string marks no control by one of the [control marks](surface-shadows.md), such as `ring-accented`, and carries no `rounded-pill` or `rounded-full`: a button on the card surface is no card.

A surface with a conditional mark, such as `md:bg-(--dms-surface-card)`, has no mark.

## Classes and fixes

The rule reports each class of a marked string, in a [class position](class-positions.md) of a template or a script and in `@apply`, and names the class to use. The fix keeps the variant prefix and the important mark:

- A radius of every corner, `rounded`, `rounded-xs` to `rounded-4xl`, `rounded-[10px]` and `rounded-(--radius-lg)`, takes `rounded-(--dms-radius-card)`.
- A border width of every side, `border`, `border-thin`, `border-thick`, `border-2`, `border-[3px]`, `border-[length:var(--x)]` and `border-(length:--other)`, takes `border-(length:--dms-card-border-width)`. A bracket that reads a calc, such as `border-[calc(var(--border-width-thin)*1.5)]`, is a fixed width too.
- A ring width with no variant prefix, `ring`, `ring-2` and `ring-[3px]`, takes `ring-(length:--dms-card-border-width)`. A card drawn by a Nuxt UI component, such as `UCard` or `UEmpty`, draws its frame with a ring.

A class that reads the card variable passes, in any spelling, and so does a calc around it: `border-[calc(var(--dms-card-border-width)*1.5)]`.

## What passes

- A side or a corner, `rounded-t-lg`, `rounded-bl-none` and `border-b-thin`, is a card joined to a neighbour or a divider inside it.
- `rounded-none`, `rounded-pill`, `rounded-full`, `rounded-[inherit]` and `border-0` are no step of the card's frame: a flat or full-bleed card, a pill and a card with no border by design.
- A border colour or style, `border-default`, `border-primary/35`, `border-dashed` and `border-[#fff]`, is no width.
- A ring under a variant, `focus-visible:ring-2` and `hover:ring`, is a focus or a hover state, and a ring colour, `ring-inset` and `ring-offset-2` are no width.
- `no-raw-border-width` reads `border-(length:--dms-card-border-width)` as no raw width.

## Declarations

In a style attribute, a `<style>` block or a stylesheet, the rule reads a rule block as a card when it reads `var(--dms-radius-card)` or `var(--dms-card-border-width)` in a `border-radius`, a `border` or a `border-width`, or when its `background` reads `var(--dms-surface-card)` and nothing in it marks a control or a pill. In a card block it reports:

- A `border-radius` of one value: `var(--radius-md)`, `12px`. It takes `var(--dms-radius-card)`. A list of corners, a zero, `inherit`, `var(--radius-pill)` and a full radius pass.
- A `border-width` of one value, and the width of a `border` shorthand: a length, `thin`, `medium`, `thick` or `var(--border-width-thin)`. It takes `var(--dms-card-border-width)`, and the fix replaces the width alone, so the style and the colour stay.

A side width, `border-top: 1px solid red`, passes. A mark in another rule block does not mark this one, and an `@apply` line is read with the classes of its rule block. An [e-mail file](e-mail-files.md) reports nothing, since a mail client reads no variable.
