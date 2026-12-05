# `@antelopejs/dms-eslint-plugin`

The design-system ESLint plugin of the AntelopeJS DMS. It reports what a frontend layer writes outside the design system: a raw HTML control an atom replaces, a hard colour, and a text size, weight, line height, letter spacing, radius or shadow off the scales. Each message names the atom, token or class to use instead.

It has no runtime dependency. A layer that only wants the lint installs this package, not `@antelopejs/dms`.

## Install

```bash
pnpm add -D @antelopejs/dms-eslint-plugin
```

Its `eslint` peer range is `^9.24.0 || ^10.0.0`.

## Quick start

Append the preset to the layer's flat config, after the config that parses `.vue` and TypeScript:

```js [frontend-vue/eslint.config.mjs]
import { antelopeNuxtConfig } from "@antelopejs/tooling-configs/eslint";
import dms from "@antelopejs/dms-eslint-plugin";

export default antelopeNuxtConfig().append(dms.configs.recommended);
```

The rules are `dms/no-raw-control`, `dms/no-hard-colour`, `dms/no-off-scale-text`, `dms/no-off-scale-typography`, `dms/no-off-scale-radius` and `dms/no-raw-shadow`. The [design-system lint guide](https://dms.antelopejs.com/docs/building/design-system-lint) lists what each reports, the steps it suggests, a config without `antelopeNuxtConfig`, and how to record a layer's existing debt in `eslint-suppressions.json`.

## The vocabulary

`@antelopejs/dms-eslint-plugin/vocabulary` exports the scales and names the rules measure against: the text, weight, line height, letter spacing, radius and shadow steps, the atom of each raw control, and the theme role of each Tailwind palette. The lint of the DMS Vue layer compares the vocabulary with the theme roles and the `--ui-radius` of the layer and of the DMS default design, and fails when they differ.
