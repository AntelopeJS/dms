---
title: "Design-system lint surface shadows"
description: What the no-fixed-surface-shadow rule reads as a card or a control, which shadow steps it reports, the class or variable its message names, and when `eslint --fix` writes it.
mode: reference
---

`dms/no-fixed-surface-shadow` reports a fixed shadow step on a card or a control. A design system themes the shadow of its cards, `--dms-card-shadow`, and of its controls, `--dms-control-shadow`, `--dms-control-shadow-flat` and `--dms-control-shadow-tile`, in its [surface atom](https://dms.antelopejs.com/docs/design-system/theme-settings#icon-wells-borders-and-shadows). A card or a control that writes `shadow-xs` draws the soft shadow under every design, so a design with `surface.cardShadow: "hard"` or `controlShadow: "hard"` still draws the soft one there.

## Marks

A string marks a surface by an unconditional class, one with no variant prefix (an important mark is fine):

- A card: `bg-(--dms-surface-card)`, `dms-card` or `rounded-(--dms-radius-card)`.
- A control: `bg-(--dms-bg-field)`, `border-accented`, `ring-accented`, `ring-(--ui-border-accented)` or `border-(--ui-border-accented)`.

A surface with a conditional mark, such as `hover:border-accented`, has no mark.

## Steps and fixes

A fixed step is a resting step, `shadow`, `shadow-2xs`, `shadow-xs` or `shadow-sm`, its variable spelling such as `shadow-(--shadow-xs)`, or `shadow-(--dms-shadow-card)`, with any variant prefix. The rule reports each one in a string that marks a surface, in a [class position](class-positions.md) of a template or a script and in `@apply`, and names the class to use:

- On a card, `shadow`, `shadow-2xs`, `shadow-xs`, `shadow-sm` and `shadow-(--dms-shadow-card)` take `shadow-(--dms-card-shadow)`, and `eslint --fix` writes it.
- On a control, `shadow-xs` takes `shadow-(--dms-control-shadow)`, and `eslint --fix` writes it. `shadow`, `shadow-2xs` and `shadow-sm` have no fix: the message names `shadow-(--dms-control-shadow)` and `shadow-(--dms-control-shadow-tile)`, the active tile of a switch or a tab.
- A string that marks a card and a control has no fix: the message names both.

The fix keeps the variant prefix and the important mark. Under the DMS default, `shadow-(--dms-control-shadow)` draws `shadow-xs`, `shadow-(--dms-control-shadow-tile)` draws `shadow-sm` and `shadow-(--dms-card-shadow)` draws `--dms-shadow-card`.

`shadow-none`, `shadow-halo*`, `shadow-glow`, `shadow-edge*`, the other `--dms-shadow-*` classes, `inset-shadow-*`, `drop-shadow-*`, `text-shadow-*` and a shadow colour such as `shadow-black/5` are no step.

## What keeps its shadow

A surface with no mark, such as a popover with `bg-default shadow-lg ring ring-default`, keeps its step. So does an elevation step, `shadow-md` and up, on a marked surface: it lifts a surface that floats, such as the widget dock's buttons or the save bar, and a floating surface keeps its own shadow.

## Declarations

In a style attribute, a `<style>` block or a stylesheet, the rule reads a `box-shadow` of `var(--shadow)`, `var(--shadow-2xs)`, `var(--shadow-xs)`, `var(--shadow-sm)` or `var(--dms-shadow-card)` against the other declarations of its rule block:

- A `background` that reads `var(--dms-surface-card)` marks a card.
- A `background` that reads `var(--dms-bg-field)`, or a `border` that reads `var(--ui-border-accented)`, marks a control.

It reports the same way, with `var(--dms-card-shadow)` and `var(--dms-control-shadow)` for the fix. A `:style` object binding is not read, and an `@apply` line is read with the classes of its rule block. An [e-mail file](e-mail-files.md) reports nothing, since a mail client reads no variable.
