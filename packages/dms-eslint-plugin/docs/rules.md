---
title: "Design-system lint rules"
description: The seventeen rules of the DMS design-system lint, each with what it reports, the class or variable its message names, what passes, and the fix `eslint --fix` applies.
mode: reference
---

Each rule of the [design-system lint](https://dms.antelopejs.com/docs/shipping/lint-and-checks) has a section below, and the documentation link an editor shows beside a message opens it. `no-raw-border-width`, `no-full-radius`, `no-mono-outside-code`, part of `no-fixed-surface-shadow` and `no-fixed-card-frame` write the class or the value they name, so `eslint --fix` applies their fix.

A value that reads a CSS variable passes the scale rules: `text-[var(--x)]`, `text-(--x)` and `[font-size:var(--x)]` alike. So do `inherit` and the other CSS-wide keywords. A shadow passes when each of its layers is a variable, or when its four lengths are zero. Class names built at run time and styles computed in a script are not read.

[Scales](scales.md) lists the steps that the messages name.

A class rule reads a string of a script as a class list only in a [class position](class-positions.md). A string anywhere else, such as a message, an object key or a [tailwind-merge](https://github.com/dcastil/tailwind-merge) group, is no class list, so `"border"` in `new Error("border")` is left alone.

## `no-raw-control`

`dms/no-raw-control` reports `<button>`, `<a>`, `<input>`, `<select>`, `<textarea>`, `<table>`, `<label>`, `<details>`, `<dialog>`, `<progress>`, `<hr>` and `<kbd>` in a template. It names the Nuxt UI atom, such as `UButton`, `ULink` or `UInput`. For an `<input>` with a `type`, it names the atom of that type, such as `UCheckbox` or `USlider`. A `<component>` counts as each element its `is` names: a static `is`, a string bound to `:is`, each branch of a conditional or a logical expression, as in `:is="link ? 'a' : 'button'"`, and a name the script binds. A top-level `const` of the script that holds a string, a conditional of strings, `computed(() => …)` of one (every `return` of a block body counts) or `ref(…)` or `shallowRef(…)` of one, with the initial value, resolves, so `:is="labelTag"` with `const labelTag = computed(() => (props.labelFor ? "label" : "div"))` reports the `<label>`. A name the rule cannot read, such as a prop, an import, a `let` or a variable of a `v-for`, is not checked.

A few DMS atoms need a raw control to work. `DmsRowButton` is a whole-row `<button>`, `DmsDropZone` a `<label>` and an `<input type="file">`, `DmsRadioRow` a `<label>` and an `<input type="radio">`, `DmsFieldRow` a `<label>`, and `DmsGridTable` a `<table>`. Each marks that raw element with a static `data-dms-atom` that holds its key (`rowButton`, `dropZone`, `radioRow`, `fieldRow`, `gridTable`), and the rule accepts it. A bound `:data-dms-atom`, the key of another atom and a control that atom does not use do not count. The message for `<button>`, `<label>`, `<input type="file">`, `<input type="radio">` and `<table>` names the atom beside the Nuxt UI one. `ATOM_CONTROLS` of the [vocabulary](../README.md#the-vocabulary) lists them, and the layer's lint fails when `DMS_ATOMS` lacks one.

## `no-undo-class`

`dms/no-undo-class` reports a class on a `UButton` or a `UInput` that undoes a size the element's variant never forces, so the class does nothing. It reads the element's static `class` and every string of a bound `:class`: string literals, each branch of a conditional or a logical expression, array elements, and a top-level `const`, `computed` or `ref` of the script, as `no-raw-control` reads `:is`. It reads the keys of an object as classes too, each one that may apply: a key whose value is literally `false` and a computed key are left out. The prop that picks the variant or the size is read the same way, a static attribute or a bound one, and is the default when absent. The rule reports only when every value the prop can take forces nothing: a value it cannot read, or one branch that forces the size, passes. It reports on the class token, and the message says why it does nothing.

| Element | Reports | Because |
| --- | --- | --- |
| `UButton` with `variant` `ghost` or `link` | `h-auto`, `w-auto`, `active:scale-100` | Only `solid` (the default), `outline`, `soft` and `subtle` buttons force a height, a square width and a press scale. |
| `UInput` with `size` `xs` | `md:text-<step>` | The compact input keeps one text size on every breakpoint, so the step it already has needs no `md:` class. |

A class with a prefix is left alone on a button, since `sm:w-auto` undoes the element's own `w-full` and works. `w-auto` on a button with a `block` prop is left alone too, since `block` makes it `w-full`. On an `xs` input, `md:text-<step>` is reported only when the step is the size the same class list already sets with a bare `text-<step>`, or `xs` when it sets none: `md:text-2xs` alone changes the desktop size and passes, and so does `text-2xs md:text-xs`. A `v-bind="props"` or a dynamic `:[name]` on the element sets props the rule cannot read, so the element passes. The rule reads templates only, so the `.css` config leaves it out.

## `no-hard-colour`

`dms/no-hard-colour` reports a Tailwind palette (`bg-gray-100`, `text-white`), a literal colour in a class (`bg-[#fff]`), a colour in a declaration (`style="color: #fff"`, a `<style>` block, a `.css` file) or an SVG paint, and a colour string in any string of a script. A colour keyword fails in a declaration and in an arbitrary class value: `color: red`, `bg-[red]`, `[color:rebeccapurple]`. `transparent`, `currentcolor` and the CSS-wide keywords pass, and so does a bare word in a script string.

A colour in a mask is alpha only, so a mask passes: `mask-image: linear-gradient(#000, transparent)`, `[mask-image:…]`, `mask-[…]` and a `maskImage` key in a script or a `:style`.

It names the role with the same shade (`bg-(--ui-color-neutral-100)`), the theme token (`text-inverted`), or the theme variables. A palette other than neutral also offers the categorical colours `bg-data-1` to `bg-data-8`. `bg-black/50` also offers `bg-media-overlay/50` for a scrim over a picture, and `text-white` offers `text-on-media-overlay`. `from-black/40` is a [gradient stop](#no-raw-effect): write `bg-(image:--dms-media-scrim-image)`.

## `no-off-scale-text`

`dms/no-off-scale-text` reports an arbitrary text size, such as `text-[13px]`, `[font-size:13px]` or `font-size: 13px`. It names the closest step, `text-md` for 13 px, or `var(--text-md)` in a declaration. A size in `em` or `%` follows its box and passes. A size under 9.5 px names `text-3xs`, and a new step goes in `design/`, in the type scale tokens.

## `no-off-scale-typography`

`dms/no-off-scale-typography` reports an arbitrary font weight, line height or letter spacing. It names a step such as `font-semibold`, `leading-tight`, `leading-5` or `tracking-wide`, or its variable in a declaration. The descriptors of an `@font-face` are not read.

## `no-off-scale-radius`

`dms/no-off-scale-radius` reports an arbitrary radius. It names a step such as `rounded-lg`, `rounded-t-xs` or `rounded-pill`, or `var(--radius-lg)` in a declaration. A shorthand such as `border-radius: 8px 8px 0 0` is read value by value and reports once. A full radius written as a value, such as `border-radius: 9999px` or `50%`, is left to [`no-full-radius`](#no-full-radius). An arbitrary class such as `rounded-[9999px]` names `rounded-pill`, so the two rules agree. A radius that reads a variable of the design, such as `rounded-(--dms-icon-well-radius)` and `rounded-(--dms-icon-well-radius-sm)`, which the `iconWell` choices set, is no arbitrary radius.

## `no-raw-shadow`

`dms/no-raw-shadow` reports an arbitrary shadow. A halo of 3 px or more names the nearest halo step: `shadow-halo-sm` for 3 px, `shadow-halo` for 4 px, `shadow-halo-lg` for 6 px and `shadow-halo-xl` for 8 px or more. A width between two steps, 5 px or 7 px, takes the wider step. The message tells the author to set the text color to the halo's color, since a halo reads the current color. A line under 3 px, or an inset halo, names a ring (`ring-2 ring-(--dms-accent-line)`). A ring of 3 px or more in a translucent colour and with no `ring-offset-*`, written in one class string, is a halo too: the rule reports its width class, so `ring-3 ring-warning/15` names `shadow-halo-sm`. Any other shadow names a shadow step or token, among them the four a design system's `surface` choices set: `shadow-(--dms-card-shadow)` for a card and `shadow-(--dms-control-shadow)`, `shadow-(--dms-control-shadow-flat)` and `shadow-(--dms-control-shadow-tile)` for the controls. In a declaration the halo names `var(--shadow-halo-sm)`, or the variable of its step, and the message tells the author to set `color`.

## `no-off-scale-spacing`

`dms/no-off-scale-spacing` reports an arbitrary length on `p`, `px`, `py`, `pt`, `pr`, `pb`, `pl`, `ps`, `pe`, `m`, `mx`, `my`, `mt`, `mr`, `mb`, `ml`, `ms`, `me`, `gap`, `gap-x`, `gap-y`, `space-x`, `space-y`, `w`, `h`, `size`, `min-w`, `min-h`, `max-w`, `max-h`, `inset`, `inset-x`, `inset-y`, `top`, `right`, `bottom`, `left`, `start` and `end`, such as `p-[7px]`, `-mt-[3px]`, `-top-[3px]`, `w-[13px]` or `gap-[0.4rem]`, and in a `padding`, `margin`, `gap`, `row-gap`, `column-gap`, `width`, `height`, `min-width`, `min-height`, `max-width`, `max-height`, `inset`, `top`, `right`, `bottom` or `left` declaration. Spacing is `--spacing` (4 px) times any multiple of 0.25, so it names `p-1.75` for 7 px, `p-px` for 1 px and `p-0` for 0. A length between two steps goes to the nearest quarter step: 2.5 px to `p-0.75`. In a declaration it names `calc(var(--spacing) * 1.75)`. A shorthand such as `padding: 7px 12px` reports once and names each step.

`auto`, a length in `em`, `%`, `vh` or `vw`, a function and a variable pass. A `calc()` of numbers, `px` lengths and `rem` lengths is folded to one length and measured: `calc(7px + 3px)` names `p-2.5`. A `calc()` that holds anything else, such as `calc(100% - 13px)`, passes.

## `no-arbitrary-layer`

`dms/no-arbitrary-layer` reports an arbitrary `z-[N]` in a class. `z-[N]` names the layer steps `z-0`, `z-10`, `z-20`, `z-30`, `z-40` and `z-50`. A variable (`z-[var(--x)]`) and `z-(--x)` pass.

## `no-raw-effect`

`dms/no-raw-effect` reports `backdrop-blur-<step>`, `backdrop-filter-[blur(8px)]`, `bg-linear-*`, `bg-radial*`, `bg-conic*`, `from-*`, `via-*`, `to-*` and other blurs and gradients that read no themed variable. Write `backdrop-blur-(--dms-blur-<purpose>)` and `bg-(image:--dms-<purpose>-image)` ([Blurs and images](https://dms.antelopejs.com/docs/design-system/theme-settings#blurs-and-images-for-your-components)); a new purpose is a formula in `dms-effects.ts`. E-mail files are exempt.

## `no-unknown-variable`

`dms/no-unknown-variable` reports a `var(--x)` that names no variable of the compiled design: in a class (`bg-(--x)`, `text-(length:--x)`, `bg-[var(--x)]`, `[color:var(--x)]`, `shadow-[var(--a),var(--b)]`), in every declaration and in any string of a script. It reports at the name. A variable is known when:

- The design ships it. `DESIGN_VARIABLES` of the [vocabulary](../README.md#the-vocabulary) holds the variables of the compiled DMS default design, of Tailwind's theme and of Nuxt UI, and the `--tw-` and `--reka-` prefixes of the variables Tailwind and Reka UI, Nuxt UI's primitives, set at run time.
- `settings.dms.variables` lists it. The setting is an array of names, where a trailing `*` matches a prefix: a project's tokens, a layer's own stylesheet, a library's `--vf-*`.
- The file declares it: `--x:` in a style, a `<style>` block or a `.css` file, a `[--x:…]` class, a `:style` key, or a string that names it alone, as `setProperty("--x", value)` does.

```js [frontend-vue/eslint.config.mjs]
export default antelopeNuxtConfig().append(dms.configs.recommended, {
  settings: { dms: { variables: ["--vf-*", "--my-token"] } },
});
```

A name that an interpolation of a template literal cuts, as in `` `var(--ui-${tone})` ``, is dynamic and is not read. A token that is missing goes in `design/`.

## `no-raw-border-width`

`dms/no-raw-border-width` reports a literal border width. A design system themes the width of its borders, so code reaches it through `--border-width-thin` (1 px by default) and `--border-width-thick` (twice thin), and through their classes `border-thin`, `border-thick`, `border-{x,y,t,r,b,l,s,e}-{thin,thick}` and `divide-{x,y}-{thin,thick}`.

In a class, in a template or in a [class position](class-positions.md) of a script, it reports `border`, `border-x`, `border-y`, `border-t`, `border-r`, `border-b`, `border-l`, `border-s`, `border-e`, a number (`border-2`, `border-b-4`), an arbitrary length (`border-[1.5px]`, `border-t-[2px]`), `divide-x`, `divide-y`, and their number and length forms, with any variant prefix and important mark (`hover:border`, `[&>kbd]:border-b-2`, `!border`, `border!`). A zero is no width and passes: `border-0`, `border-t-0`, `divide-y-0`, `border-[0px]`. A width that reads a variable passes (`border-(length:--x)`, `border-[calc(var(--border-width-thin)*1.5)]`), and `no-unknown-variable` judges the variable. A colour or a style passes: `border-default`, `border-(--ui-border)`, `border-primary/35`, `border-dashed`.

In a declaration it reports `border-width`, every `border-*-width` longhand (`border-top-width`, `border-inline-start-width` and the others), and the length of the `border` and `border-<side>` shorthands, in a `style` attribute, a `:style` object, a `<style>` block, a `.css` file and a script style object. `0`, `none`, a variable and the CSS-wide keywords pass.

The fix writes the token for the two widths it knows. `1px` and a bare `border` become thin, and `2px` becomes thick:

| Written | Fixed to |
| --- | --- |
| `border`, `border-1`, `border-[1px]` | `border-thin` |
| `border-b-2`, `border-[2px]` | `border-b-thick`, `border-thick` |
| `divide-y`, `divide-x-2` | `divide-y-thin`, `divide-x-thick` |
| `border-width: 1px`, `border: 2px solid red` | `border-width: var(--border-width-thin)`, `border: var(--border-width-thick) solid red` |

The variant prefix and the important mark stay on the fixed class: `hover:border` becomes `hover:border-thin`. In a shorthand the fix replaces the length only and keeps the style and the colour. Any other width reports with no fix, because a token would change the border: `border-[1.5px]`, `border-l-4`, `border-8`, the keywords `thin`, `medium` and `thick` of a declaration, and any other length. The message names `border-thin`, `border-thick`, or a calc on `var(--border-width-thin)` such as `border-[calc(var(--border-width-thin)*1.5)]`.

## `no-full-radius`

`dms/no-full-radius` reports a full radius outside an avatar. A design system themes the pill radius, `--radius-pill` (`calc(infinity * 1px)` by default), and code reaches it through `rounded-pill` and `rounded-{s,e,t,r,b,l,ss,se,ee,es,tl,tr,br,bl}-pill`. A true circle belongs to an avatar alone.

In a class, in a template or in a [class position](class-positions.md) of a script, it reports `rounded-full` and every side and corner form (`rounded-s-full`, `rounded-tl-full`), with any variant prefix and important mark. In a declaration it reports `border-radius` and each corner longhand set to a full radius: 9999 px and up, `calc(infinity * 1px)`, or 50% and up. A shorthand is read value by value, so `border-radius: 9999px 0 0 9999px` reports its first and last value. An arbitrary class such as `rounded-[9999px]` is [`no-off-scale-radius`](#no-off-scale-radius)'s, and names `rounded-pill` too.

The fix writes `rounded-full` as `rounded-pill`, `rounded-s-full` as `rounded-s-pill`, and a full radius of a declaration as `var(--radius-pill)`, with the prefix and the important mark kept.

An avatar keeps its circle, so the rule passes:

- A class on a template element whose tag name contains `avatar` in any case: `<UAvatar>`, `<CardAvatar>`, `<user-avatar>`. A string bound on that element, such as `:ui="{ root: 'rounded-full' }"`, counts.
- Any class string, declaration and stylesheet of a file whose base name contains `avatar` in any case: `ProfileAvatar.vue`, `useProfileAvatar.ts`, `avatar.css`.
- A class string inside an object property whose key contains `avatar` in any case, at any depth, as in a Nuxt UI theme: `avatar: { slots: { root: "rounded-full" } }`.

## `no-mono-outside-code`

`dms/no-mono-outside-code` reports `font-mono` outside code content. `font-mono` and `--font-mono` are the code font. A label, an ID, a count or a piece of metadata takes `font-label` (`--font-label`, the mono font in the DMS default), and a value or an amount takes `font-data` (`--font-data`, the body font in the DMS default).

It reports the class `font-mono`, in a template or in a [class position](class-positions.md) of a script, with any variant prefix and important mark, the arbitrary forms that read the variable (`font-(--font-mono)`, `font-[var(--font-mono)]`, `font-(family-name:--font-mono)`), and `@apply font-mono` in a stylesheet or a `<style>` block.

Code content passes. A class on a template element `code`, `pre`, `kbd` or `samp` is left alone, because Tailwind's preflight already gives those elements the mono font. The element must carry the class itself: a `<span class="font-mono">` inside a `<code>` reports, and so does a component named `Code`. A class string in a [class position](class-positions.md) of a script and a slot of `tv()` report, since they name no element.

The fix writes `font-label`, the same font in the DMS default. The rule also offers an ESLint suggestion that writes `font-data`, so an editor shows both and applies the one that fits the text. The message says so: font-mono is the code font; put code in `<code>`, `<pre>`, `<kbd>` or `<samp>`; use font-label for labels, IDs, counts and metadata, font-data for values and amounts.

## `no-raw-nav-style`

`dms/no-raw-nav-style` reports a style of the sidebar or of the active menu item that a design system cannot set. The sidebar draws its own colors, `--dms-sidebar-*`, and the active item draws the style `nav.active` picks, in `--dms-nav-active-*` in the menu, `--dms-sidebar-nav-active-*` inside the sidebar and `--dms-nav-bar-active-*` in the horizontal bar. A class or a variable of a component that goes around them is the same look in every design system. It reports four things:

- A colour utility (`bg`, `text`, `border`, `ring`, `inset-ring`, `outline`, `divide`, `fill`, `stroke`, `shadow`, with any `before:`, `after:` or `hover:` prefix) in the active branch of a navigation theme, unless it reads one of those variables: `before:bg-(--dms-nav-active-bg)` passes, `before:bg-primary/10` reports. The active branch is the `class` of a compound variant with `active: true` and `variants.active.true`, also written `isActive`. A navigation theme sits under the key `navigationMenu` or `dashboardSidebar`, or in a constant named `NAVIGATION_MENU_*`, `navigationMenu…` or `dashboardSidebar…`, or is a `tv()` in a file under `components/navigation/` or one whose name holds `Sidebar`.
- A colour utility behind a variant that marks the current page's link, in the same themes and in any template or string of those files: `aria-[current=page]:`, `aria-current:`, `data-active:`, `data-[active]:`, `data-[active=true]:`, `[&.router-link-active]:` and `[&.router-link-exact-active]:`, with the same exception.
- A background colour on the sidebar itself, other than the `dms-sidebar` class, which paints `--dms-sidebar-bg`, or `bg-(--dms-sidebar-bg)`: a `bg-*` on `UDashboardSidebar`, on an element with `data-dms-persistent-sidebar`, in the `root` slot of the `dashboardSidebar` theme, or in the `root` of a `ui` constant of a file named for the sidebar.
- A variable of the sidebar or of the nav that a component declares: `--dms-sidebar-*`, `--dms-nav-active-*`, `--dms-nav-bar-active-*` or `--dms-sidebar-nav-active-*`, in an arbitrary property class such as `[--dms-sidebar-bg:red]`, a `style` attribute, a `:style` object, `style.setProperty`, a `<style>` block or a `.css` file. The one rule that may declare them is `.dms-sidebar` of the layout's stylesheet. Set a variable with a token, `dms.sidebar.bg`, or with `components.sidebar` and `components.nav`.

Semantic classes inside the sidebar pass, since the scope remaps them: `text-muted`, `hover:bg-elevated` and `border-default` draw the sidebar's colors there. So do the breadcrumb's `aria-[current=page]:text-highlighted`, the stepper's `group-data-[state=active]:`, the `active` of the `link` theme (`ULink`) and of the command palette, and a compound variant with `variant: "link"`, which is the tab strip of a record's sub-navigation and keeps its accent underline. Only the root of the sidebar is its own background: a `bg-*` on its body, its footer or an element inside passes.

## `no-fixed-surface-shadow`

`dms/no-fixed-surface-shadow` reports a resting shadow step (`shadow`, `shadow-2xs`, `shadow-xs`, `shadow-sm`) on a card or a control, which the [surface atom](https://dms.antelopejs.com/docs/design-system/theme-settings#icon-wells-borders-and-shadows) themes. A card takes `shadow-(--dms-card-shadow)` and a control `shadow-(--dms-control-shadow)`, which `eslint --fix` writes where the step leaves no choice. [Surface shadows](surface-shadows.md) lists the marks, the steps and the fixes.

## `no-fixed-card-frame`

`dms/no-fixed-card-frame` reports a corner radius or an all-sides border width that a card sets for itself, since a design system themes both: `--dms-radius-card` for the corners and `--dms-card-border-width`, which the [surface atom](https://dms.antelopejs.com/docs/design-system/theme-settings#icon-wells-borders-and-shadows) sets, for the border. A card takes `rounded-(--dms-radius-card)` and `border-(length:--dms-card-border-width)`, or `ring-(length:--dms-card-border-width)` when a ring draws its frame, which `eslint --fix` writes. [Card frames](card-frames.md) lists the marks, the classes and declarations it reads, and what passes.

## E-mail files and the token rules

`no-raw-border-width`, `no-full-radius`, `no-mono-outside-code`, `no-fixed-surface-shadow` and `no-fixed-card-frame` report nothing in an [e-mail file](e-mail-files.md): a mail client reads no variable, so it cannot read a token class either.
