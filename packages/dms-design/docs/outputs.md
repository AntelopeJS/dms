---
title: "Compiler outputs"
description: "What compileDesign returns for a design system: the CSS variables, the Nuxt UI colors, the resolved values, the public variables and the agent context."
mode: reference
---

`compileDesign(sources, { formulas, onColours, inputRoles, publicFormulas, choiceFormulas })` returns:

- `css`: the tokens of the sets in `@layer theme` on `:root, :host`, then one block per context in `@layer dms`: `:root`, `.dark`, `:root.dms-increase-contrast`, and `:root.dms-increase-contrast.dark, .dms-increase-contrast .dark`. A token sits in the block of the context that declares it, and a formula sits in its own block. Either one comes again in a later block wherever the cascade would give another value, so a `.dark` set on a part of the page gets its own values. A token that another package declares, `declaredBy`, is left out. `css` ends with the rules of the atom settings in `@layer utilities`, described under `ui`.
- `uiColors`: the palette of each role, for the Nuxt UI app config. The later source wins.
- `inputRoles`: the role each input role follows.
- `colorModes`: the color modes the design system supports, `light` before `dark`. It holds the `colorModes` of the last source that lists them, and both modes when none does. A system with one mode renders in it whatever the person picks as light or dark. The CSS of every system keeps its `:root` and `.dark` blocks, so `colorModes` changes no byte of `css`.
- `ui`: what the atom settings add to the Nuxt UI app config, by key. It holds `defaultVariants` for `fill` and `color`. The other stepped settings are the rules at the end of `css`. The `sidebar`, `nav`, `iconWell`, `surface`, `chart` and `canvas` choices add neither a `ui` entry nor a rule: they compile to variables, described under `choiceFormulas` below. They select the markers that every instance carries, which the DMS's own `ui` config puts on Nuxt UI atoms and which a DMS atom names in `data-dms-atom`:
  - `dms-atom--<key>` for every instance.
  - `dms-atom-color--<role>` for the scope of a role.
  - `dms-atom-variant--<role>-<fill>` for the scope of a variant, so a narrower scope weighs more.

  An icon-only instance, marked `dms-atom-square`, keeps its size and takes the corner radius only. A field with a leading icon, marked `dms-atom-leading`, keeps the start of its inline padding for the icon. None of these rules reaches inside an element marked `data-dms-chrome`, the mockup editor, or `data-dms-design-surface`, a design surface.
- `componentsCss`: the same rules for the design surfaces (`data-dms-design-surface`): the editor's design boards, and a mockup's page preview, which marks its document with it. The editor puts them in the page for the design it edits, which can be the draft of a mockup.
- `resolved`: the value the CSS gives each variable in `light` and in `dark`, at normal contrast, for targets that run no CSS variables, such as e-mails. It holds the tokens and the palette steps of each role as Nuxt UI names them, such as `--ui-color-primary-400`. The `neutral` role reads from the `old-neutral` palette, as Nuxt UI reads it. It also holds the formulas that no token replaces, once their `var()` references resolve and their `color-mix(in srgb, …)` are computed. A formula that reads a variable no source declares, that mixes in another space, or that mixes `currentColor`, has no value here. A `var()` that names a fallback, such as `var(--spacing, 0.25rem)`, takes the variable's value when a source declares it and the fallback when none does.

  Every color is sRGB, `#rrggbb` or `rgba(r, g, b, a)`, because e-mail clients read no other color syntax reliably. A formula that is the keyword `transparent`, `black` or `white` gives that color in this form. In Gmail, an `oklch()` in an inline style drops every inline style of its element. A color of another space gives its `hex` fallback when it has one. Otherwise it gives its CSS Color 4 conversion, clipped to the sRGB gamut.
- `increasedContrast`: the same values in `light` and in `dark` at increased contrast, where the compiler also chooses the ink of each label.
- `context`: Markdown for the design context of an agent, with the brand name, the vision in a fence, and the roles.
- `publicVariables`: the contract the DMS gives agents and sketches, sorted by name. Each entry is a variable `name`, the path and `type` of the `token` that sets it, and its `description`. A DMS formula has no `token`.
- `tailwindTheme`: a Tailwind `@theme reference` block. It names the variables that `css` declares under the default input in the color, font, text, shadow, border-width, and default namespaces of Tailwind, and the one radius variable `--radius-pill`. The stylesheet that Tailwind processes includes it after Tailwind and Nuxt UI, which gives `bg-dms-500`, `text-md`, `shadow-halo`, `border-thin` or `rounded-pill` a class. `css` alone gives their values, and Tailwind writes none of them. A token that Tailwind declares itself and that changes in dark only stays Tailwind's, so its light value is kept.

  A shadow class writes the value its theme gives into its rule, so the theme gives each shadow as `var(--shadow-<name>)`, which follows light and dark: `shadow-edge` casts the dark edge in dark. The theme leaves out Tailwind's own scale, `--shadow-2xs` to `--shadow-2xl`, so `shadow-sm` and its kin stay what Tailwind writes.

  The `--border-width-` namespace gives `border-thin` and `border-thick`, their side forms such as `border-b-thin`, and `divide-x-thin`, `divide-y-thick` and the rest. `--default-border-width` and `--default-ring-width` name the width that the bare `border`, `divide-x`, `divide-y` and `ring` classes draw, which Nuxt UI's atoms use for their edges. The theme names `--radius-pill` alone of the radius variables, which gives `rounded-pill` and its per-corner forms. Naming `--radius-xs` to `--radius-xl` would make Tailwind inline them into the `rounded-*` classes of Nuxt UI's atoms, in place of the variables that the page declares.

`formulas` adds CSS declarations per block, such as `--ui-primary: var(--ui-color-primary-700)`. A formula holds in its block and in the blocks that inherit from it, as `.dark` inherits from `:root`. `inputRoles` declares the input roles that the formulas read, each with its default role. Where a formula reads an input role, such as `var(--ui-color-assistant-600)`, the compiler writes the role that the input role follows, such as `var(--ui-color-secondary-600)`. `publicFormulas` names the formula variables in the contract, each with what it is for.

`onColours` declares the variables that hold text on a fill, each with its `fill` and the `inks` to try. For example, `--ui-on-success` sits on `var(--ui-color-success-500)` and tries `var(--ui-color-success-950)`, then `var(--ui-color-success-50)`. In light and in dark, at normal and at increased contrast, the compiler writes the first ink that reads at 4.5:1 or more on the fill. When none does, it writes `#000000` or `#ffffff`, whichever reads better, and that always reaches 4.5:1. The compiler writes the ink in `:root`, and again in each dark or increased-contrast block that chooses another ink. A token of the variable is the design system's own ink and wins, even below 4.5:1. A fill with no opaque value is an issue, because no ink can be checked on it.

`choiceFormulas` holds the variables of the named choices of the `sidebar`, `nav`, `iconWell`, `surface`, `chart` and `canvas` atoms, by atom, key and value: `choiceFormulas.sidebar.layout.floating`, `choiceFormulas.nav.active.solid`, `choiceFormulas.surface.cardShadow.hard`, `choiceFormulas.canvas.backdrop.aurora`. Every value of a key has an entry, each a record of variable and CSS value. The compiler adds the entry of the value a design system chooses, else the key's first value, to the formulas of the `light` and `dark` blocks. The values read the page's colors, so a `.dark` set on a part of the page resolves them again from that part's colors. They reach `css`, `resolved` and `increasedContrast` as the other formulas do, and a token of one of the variables wins over the entry. Without `choiceFormulas`, a choice compiles to nothing. `dmsDefaultDesign()` returns the table, and [The sidebar and the nav](sidebar-and-nav.md), [Icon wells and surfaces](icon-wells-and-surfaces.md) and [The chart](chart.md) list its variables.

`resolveDesign(sources, input)` returns the tokens that the resolver gives one input, each with its type, its value, its CSS variable, and its CSS text. A token set only in `light` is not among the dark ones.

## What each context holds

`:root` holds the light theme at normal contrast, and every other block inherits from it. In each context, a variable takes the first of these values:

1. The token that the resolver gives that context.
2. The DMS formula of that context, its own or the one it inherits.
3. The token that `:root` holds, from `light` or from `normal` contrast.

A token set only in `light` therefore replaces a formula in light, also at increased contrast, and dark keeps the formula, which the compiler writes again in `.dark`. A token set only in `light` for a variable without a formula holds in dark too, as the durations of the DMS default do, and `resolved.dark` reports it. A token set only in `dark` or at `increased` contrast never reaches light or normal contrast.
