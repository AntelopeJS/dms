---
title: "Compiler outputs"
description: "What compileDesign returns for a design system: the CSS variables, the Nuxt UI colors, the resolved values, the public variables and the agent context."
mode: reference
---

`compileDesign(sources, { formulas, onColours, inputRoles, publicFormulas })` returns:

- `css`: the tokens of the sets in `@layer theme` on `:root, :host`, then one block per context in `@layer dms`: `:root`, `.dark`, `:root.dms-increase-contrast` and `:root.dms-increase-contrast.dark, .dms-increase-contrast .dark`. A token sits in the block of the context that declares it, a formula in its own block, and either again in a later block wherever the cascade would give another value, so a `.dark` set on a part of the page gets its own values. A token another package declares, `declaredBy`, is left out.
- `uiColors`: the palette of each role, the later source winning, for the Nuxt UI app config.
- `inputRoles`: the role each input role follows.
- `ui`: what the atom settings add to the Nuxt UI app config, by key: `defaultVariants` for `fill` and `color`. `css` ends with the rules of the stepped settings in `@layer utilities`. They select the markers every instance carries, which the DMS's own `ui` config puts on Nuxt UI atoms and a DMS atom names in `data-dms-atom`: `dms-atom--<key>`, `dms-atom-color--<role>` for a role's scope, `dms-atom-variant--<role>-<fill>` for a variant's, so a narrower scope weighs more. The shape reaches labelled instances only (`dms-atom-square` keeps an icon-only button square), and a field's inline padding keeps its start when it has a leading icon (`dms-atom-leading`). None of these rules reaches inside an element marked `data-dms-chrome`, the mockup editor.
- `componentsCss`: the same rules for the editor's design surfaces (`data-dms-design-surface`), which the editor puts in the page for the design it edits, a mockup's draft among them.
- `resolved`: the value the CSS gives each variable in `light` and in `dark`, at normal contrast, for targets that run no CSS variables, such as e-mails. It holds the tokens, the palette steps of each role as Nuxt UI names them (`--ui-color-primary-400`, the `neutral` role read from the `old-neutral` palette as Nuxt UI reads it), and the formulas no token replaces, once their `var()` references resolve and their `color-mix(in srgb, …)` are computed. A formula that reads a variable no source declares, or mixes in another space, has no value here.

  Every color is sRGB, `#rrggbb` or `rgba(r, g, b, a)`: e-mail clients read no other color syntax reliably, and in Gmail an `oklch()` in an inline style drops every inline style of its element. A color of another space gives its `hex` fallback when it has one, or else its CSS Color 4 conversion, clipped to the sRGB gamut.
- `increasedContrast`: the same values in `light` and in `dark` at increased contrast, where the compiler also chooses each label's ink.
- `context`: Markdown for an agent's design context, with the brand name, the vision in a fence and the roles.
- `publicVariables`: the contract the DMS gives agents and sketches, sorted by name. Each entry is a variable `name`, the path and `type` of the `token` that sets it, or none for a DMS formula, and its `description`.
- `tailwindTheme`: a Tailwind `@theme reference` block naming the variables `css` declares under the default input in Tailwind's color, font, text and default namespaces. Included in the stylesheet Tailwind processes, after Tailwind and Nuxt UI, it gives `bg-dms-500` or `text-md` a class, while `css` alone gives their values: Tailwind writes none of them. A token Tailwind declares itself, changed in dark only, stays Tailwind's, so its light value is kept.

`formulas` adds CSS declarations per block, such as `--ui-primary: var(--ui-color-primary-700)`. A formula holds in its block and in the blocks that inherit from it, as `.dark` inherits from `:root`. `inputRoles` declares the input roles the formulas read, each with its default role. A formula reads one where it reads a role, `var(--ui-color-assistant-600)`, and the compiler writes the role it follows, `var(--ui-color-secondary-600)`. `publicFormulas` names the formula variables in the contract, each with what it is for.

`onColours` declares the variables that hold text on a fill, each with its `fill` and the `inks` to try, such as `--ui-on-success` on `var(--ui-color-success-500)` with `var(--ui-color-success-950)`, then `var(--ui-color-success-50)`. In light and in dark, at normal and at increased contrast, the compiler writes the first ink that reads at 4.5:1 or more on the fill, else `#000000` or `#ffffff`, whichever reads better, which always reaches 4.5:1. The ink is written in `:root`, and again in the dark or increased-contrast block that chooses another one. A token of the variable is a design system's own ink and wins, also one below 4.5:1. A fill with no opaque value is an issue, since no ink can be checked on it.

`resolveDesign(sources, input)` returns the tokens the resolver gives one input, each with its type, value, CSS variable and CSS text: a token set only in `light` is not among the dark ones.

### What each context holds

`:root` holds the light theme at normal contrast, and every other block inherits from it. In each context, a variable takes the first of:

1. the token the resolver gives that context;
2. the DMS formula of that context, its own or the one it inherits;
3. the token that `:root` holds, from `light` or from `normal` contrast.

So a token set only in `light` replaces a formula in light, also at increased contrast, and dark keeps the formula: the compiler writes the formula again in `.dark`. A token set only in `light` for a variable without a formula holds in dark too, as the durations of the DMS default do, and `resolved.dark` reports it. A token set only in `dark` or at `increased` contrast never reaches light or normal contrast.
