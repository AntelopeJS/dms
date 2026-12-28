---
title: "Design-system lint class positions"
description: Where a string of a script is a class list for the design-system lint rules, and which strings they never read as classes.
mode: reference
---

A `.vue` template reads each class attribute and each class binding. A script reads a string as a class list only where the file writes classes. Every other string of a script is no class list, so a rule that reports or rewrites a class never touches it. That covers a message, a key of an object, a plain constant and the groups of a tailwind-merge config such as `"border-t"`.

Two reads still cover every string of a script. `no-hard-colour` reads a colour literal in it, and `no-unknown-variable` reads each `var(--x)` in it. A declaration, such as the `style` of a render function's props, is read as before.

## Where a class position starts

A string sits in a class position when it is, or flows into, the value of one of these:

- A property, a field, a getter or a method of a class, a variable, a function or a bound attribute of the template whose name ends in `class`, `classes` or `className`, in any case or with a prefix: `class`, `className`, `headerClass`, `rowClasses`, `EYEBROW_CLASS`, `active-class`. A function of that name counts its `return`, and a destructured property of that name its default.
- A property or a variable named `ui`, or ending in `Ui`, `_UI`, `Theme` or `_THEME`, and a bound `:ui`. Its value is a theme.
- A property or a variable ending in `Compounds` or `_COMPOUNDS`, and a `compoundVariants` or `compoundSlots` key.
- An argument of `cn`, `clsx`, `cx`, `classnames`, `classNames`, `twMerge`, `twJoin` or `normalizeClass`, and the first argument of `tv()`, which is a theme.
- The value assigned to `className` or to any name that ends in `class`, as in `el.className = "border"` or `el["className"] = "border"`, and an argument of `el.classList.add`, `remove`, `toggle` or `replace`.

## What a position reads

A class list is a string, the text of a template literal, each element of an array, each branch of a conditional or a logical expression, each side of a `+`, a spread, and a TypeScript `as`, `satisfies` or `!`. An object read as a class list has its string keys as classes, as Vue reads `{ "border": on }`. A key written without quotes is not read, because a fix could not keep the key valid. An object whose every value is a string is a map of slots, such as `{ base: "border" }`, and is read as a theme.

A theme is a `tv()` or Nuxt UI theme, such as `ui` in `app.config.ts`. Its values are class lists at any depth, and its keys are never classes. A theme skips the keys `defaultVariants`, `tv`, `twMergeConfig`, `colors` and `icons`. In `compoundVariants` and `compoundSlots` only the `class` or `className` of each entry is read. Its selector values and its `slots` are variant names.

## How a position follows a name

The read follows an identifier to the `const` or the function of the same file that defines it, so `const FRAME = "border"` is a class list when `cn(FRAME)` or `:class="FRAME"` reads it. It follows:

- A member, `SIZES[size]` or `LOOKS[state].class`. An object or an array then gives only the property the path names, so `{ class: "border", label: "border" }` reads `class` alone. A computed key picks every property.
- `computed`, `ref`, `shallowRef`, `readonly`, `toValue` and `unref`, and the `return` of a function of the file.
- `.join`, `.filter`, `.concat`, `.trim` and `.flat` on a list.
- A `v-for` alias of the template, which stands for each item of the list it iterates. A destructured alias, `{ tone } in ROWS`, stands for that property of each item.

## What is never read

- The key of a theme, the value of `defaultVariants` and a selector of a compound.
- The second argument of `tv()` and the `twMergeConfig` of `createTV()` or of `extendTailwindMerge()`. They are tailwind-merge options.
- A string that no class position reaches: a constant that only another file imports, a list passed as a component prop under a name that does not end in `class`, and an argument of a function that is not a joiner. Name the constant after a class, or pass it through `cn()`, to have it read.
