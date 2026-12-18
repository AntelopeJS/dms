# `@antelopejs/dms-design`

The design system format of the AntelopeJS DMS and its compiler. A design system is a folder of DTCG 2025.10 tokens in a `theme.json` envelope. The compiler turns it into the CSS variables of the dashboard, the Nuxt UI `ui.colors`, resolved values for e-mails and a context for agents.

The package is plain TypeScript. It imports no Vite, no Vue and no DMS runtime. The Vite plugin of the DMS, the `design_*` tools, the assistant and the e-mail build all read design systems through it.

## What it does

- Reads a design folder (`theme.json`, the vision, the DTCG resolver document and its token files) and reports every problem at once, each with its file and path.
- Resolves the tokens for one input, made of the `theme` axis (`light` or `dark`) and the `contrast` axis (`normal` or `increased`). Design systems stack. The DMS default comes first, and a project's `design/` folder lies over it.
- Compiles the stack to CSS whose text depends on the values alone, so the same source gives the same bytes.
- Imports a Tailwind theme, Figma variables or a Tokens Studio export as a proposal the person checks, and exports a design system as DTCG and as a `DESIGN.md` for agents.

## Install

```bash
pnpm add @antelopejs/dms-design
```

## Quick start

```ts
import {
  compileDesign,
  dmsDefaultDesign,
  readDesign,
} from "@antelopejs/dms-design";

const dms = dmsDefaultDesign();
const project = readDesign("design");
const compiled = compileDesign(
  project === undefined ? dms.sources : [...dms.sources, project],
  dms,
);

console.log(compiled.css);
console.log(compiled.uiColors.primary);
console.log(compiled.resolved.dark["--ui-bg"]);
```

A project's `design/` lies over the [DMS default](#the-dms-default) and holds only its differences. `readDesign` returns `undefined` for a folder without `theme.json`. It throws a `DesignError` whose `issues` list each problem with its `file`, `path` and `message`.

## The design folder

```text
design/
  theme.json
  vision.md
  brand/logo.svg
  tokens/design.resolver.json
  tokens/base.tokens.json
  tokens/light.tokens.json
  tokens/dark.tokens.json
```

### `theme.json`

Every field is optional. Paths are relative to the folder and written plain, without percent-encoding or control characters. A path may not leave the folder, through `..` or through a link. `readDesign` refuses a file whose real path is outside the folder.

| Field | Holds |
| --- | --- |
| `brand.name` | The application's name. |
| `brand.logo` | The logos by slot (`default`, `collapsed`, `favicon`, `email`), each `{ "light": "brand/…", "dark": "brand/…" }`. Logos live in `brand/`. The `email` logo is a PNG or a JPEG. |
| `vision` | A Markdown file of at most 2,000 characters, the brand vision an agent reads before it designs. |
| `resolver` | The DTCG resolver document that lists the token files. |
| `colorModes` | The color modes the design system supports: `["light"]`, `["dark"]` or both, both when absent. A system with one mode renders in it whatever the person picks. |
| `roles` | The palette of each Nuxt UI color role: `primary`, `secondary`, `success`, `info`, `warning`, `error`, `neutral`. A role's palette holds every step from 50 to 950 in light and in dark, because Nuxt UI and the DMS read each one. A missing step is an issue at `roles.<role>`. |
| `inputRoles` | The role each DMS input role follows, such as `{ "assistant": "secondary" }`. The DMS declares its input roles. A design system only points each at one of the seven roles. |
| `components` | The settings of the atoms the design system tunes, by atom and scope. See [Atom settings](#atom-settings). |
| `$extensions` | Vendor data, any JSON under a vendor's key. Under `com.antelopejs.dms`, `seeds` holds what the editor made each role's own palette from: `{ "color": "#E11D48" }`, the hex as typed, or `{ "palette": "zinc", "shades": { "100": "#f3f3f6" } }`, a copy of a named palette with the steps edited by hand. A `{ color }` seed may hold `shades` too. The compile ignores it: the palettes stay ordinary tokens, `seed` for primary and `seed-<role>` for the others. An older DMS reads it as vendor data. |

```json
{
  "brand": { "name": "Maison Ocre" },
  "vision": "vision.md",
  "resolver": "tokens/design.resolver.json",
  "roles": { "primary": "terracotta" }
}
```

### The resolver

The resolver document follows the DTCG 2025.10 resolver module. Its `sets` apply under every input, and its modifiers are the two axes the DMS compiles: `theme`, with `light` and `dark`, and `contrast`, with `normal` and `increased`. A system that lists one mode in `colorModes` may leave the other out of `theme`. [The resolver](docs/resolver.md) covers the sources, the references and the bounds of the reader.

### Tokens

Token files follow the DTCG 2025.10 format. Every token must reach the CSS, which sets these limits:

- The types are `color`, `dimension`, `fontFamily`, `fontWeight`, `duration`, `cubicBezier`, `number`, `shadow`, `strokeStyle` (a keyword), `border`, `transition` and `gradient`. `typography` has no single CSS value and is refused.
- A `gradient`'s `$value` is its stops, as DTCG writes them: an array of 2 to 8 objects `{ "color", "position" }`, each a color (or an alias to one) and a position from 0 to 1 (or an alias to a `number` token), the positions never decreasing. An extra key, fewer than 2 or more than 8 stops, a position outside 0 to 1, a position smaller than the one before it, and CSS gradient text are refused. A whole `$value` may alias another gradient. It compiles to the stop list alone, each color with its percent and no shape, `#7c3aed 0%, rgb(245 158 11 / 0.4) 100%`: the CSS that uses it writes the shape, as in `linear-gradient(135deg, var(--dms-accent-gradient))`. `resolved` gives the same list with sRGB colors.
- An alias names a whole token, `{color.clay.800}`, as the `$value` or as a part of a composite value. A `$ref` inside a token (the format's JSON Pointer alias), `$extends` and `$root` are refused.
- A name holds letters, digits, `-` and `_`. A token compiles to the CSS variable of its path, dots turned to dashes: `ui.bg-muted` becomes `--ui-bg-muted`, and `color.terracotta.500` becomes `--color-terracotta-500`, the variable Tailwind and Nuxt UI read for the `terracotta` palette.
- An sRGB color with a `hex` must have components that round to that hex.
- A token without a `$description` takes its nearest group's.

### The DMS extension

A token or a group may hold two keys under `$extensions` `com.antelopejs.dms`:

- `public`: `true` puts the variable in the contract the DMS gives agents and sketches. A sketch receives these variables, the skills and `DESIGN.md` present them, and the sketch validator accepts them. The dashboard keeps every variable. Renaming or removing a public variable is a breaking change.
- `declaredBy`: `tailwindcss` or `@nuxt/ui`, the package whose stylesheet already declares the variable with this value. The CSS leaves the token out, and the token still resolves, feeds aliases and gives `resolved` its value.

A group's value applies to each token below it, unless a nearer group or the token sets its own, as `$type` does. Another key under `com.antelopejs.dms`, or a value of another kind, is refused. Other vendors' keys are kept and not read.

```json
{
  "brand": {
    "$extensions": { "com.antelopejs.dms": { "public": true } },
    "ink": { "$type": "color", "$value": "{color.clay.800}" }
  }
}
```

A variable stays public when a later design system sets its value without the flag. A project changes a public value, not the contract. A project's own token joins the contract with `"public": true`.

### Atom settings

`components` tunes a closed list of atoms, each compiled to its Nuxt UI `ui` key. The `sidebar`, the `nav`, the `iconWell`, the `surface`, the `chart` and the `canvas` are DMS atoms that compile to variables instead, as does the `primaryFill` choice of the `button`. A setting sits under a scope. The scope is `*` for every instance, a color role such as `primary`, or a role and a fill such as `primary-solid`. A narrower scope wins over a wider one, and a later design system wins per atom, scope and setting.

| Atom | Scopes | Settings |
| --- | --- | --- |
| `button` | `*`, a role, a role and a fill (`solid`, `outline`, `soft`, `subtle`, `ghost`, `link`) | `padX`, `padY`, `text`, `radius`; `fill`, `color` and `primaryFill` under `*` |
| `badge` | `*`, a role, a role and a fill (`solid`, `outline`, `soft`, `subtle`) | `padX`, `padY`, `text`, `radius`; `fill` and `color` under `*` |
| `input` | `*` | `padX`, `padY`, `text`, `radius`; `fill` (`outline`, `soft`, `subtle`, `ghost`, `none`) |
| `card` | `*` | `radius` |
| `label` | `*` | `case`, `tracking`, `weight` |
| `sidebar` | `*` | `layout` |
| `nav` | `*` | `active` |
| `iconWell` | `*` | `corners` |
| `surface` | `*` | `border`, `cardShadow`, `controlShadow`, `translucency`, `blur` |
| `chart` | `*` | `barRadius`, `legendMarker`, `grid`, `seriesFill`, `donutThickness`, `lineWidth`, `labelFont` |
| `canvas` | `*` | `backdrop` |

Each stepped setting takes a step:

- `padX` and `padY` take a Tailwind spacing step. `3` is `calc(var(--spacing) * 3)`, so it follows the density.
- `text` takes a Tailwind text size, `xs`, `sm`, `base`, `lg` or `xl`.
- `radius` takes `none`, a step from `xs` to `2xl` of the radius scale, or `full`.
- `case` takes `none`, `uppercase`, `lowercase` or `capitalize`, and compiles to `text-transform`.
- `tracking` takes `tighter`, `tight`, `normal`, `wide`, `wider` or `widest`, and compiles to `letter-spacing: var(--tracking-<step>)`.
- `weight` takes `normal`, `medium` or `semibold`, and compiles to `font-weight: var(--font-weight-<step>)`.

The `label` atom is the small label of the dashboard: its eyebrow, which a DMS element marks with `dms-atom--label` or `data-dms-atom="label"`. Its defaults live in the dashboard's classes, so a design system that sets none renders the same as the DMS default.

`fill` and `color` are the variant and the color an instance draws when it names none. `primaryFill` is a named choice of the button, `solid`, `gradient` or `glow`, for the fill of the primary solid button: [The primary button's fill](docs/button.md) lists the variables it compiles to, the `dms.accent-gradient` token that pins the stops, and how the compiler chooses the label's ink across the gradient.

```json
{
  "components": {
    "button": { "*": { "radius": "full" }, "neutral-ghost": { "padX": "2" } },
    "card": { "*": { "radius": "lg" } }
  }
}
```

### The named choices

`sidebar`, `nav`, `iconWell`, `surface`, `chart` and `canvas` take named choices, not a step, the first value being the DMS default's: `layout` (`flush`, `floating`), `active` (`tinted`, `solid`, `outline`), `corners` (`rounded`, `circle`, `square`), `border` (`thin`, `thick`, `none`), `cardShadow` and `controlShadow` (`soft`, `none`, `hard`, `diffuse`, `glow`), `translucency` (`opaque`, `frosted`, `glass`), `blur` (`none`, `sm`, `md`, `lg`, `xl`), `backdrop` (`glow`, `none`, `wash`, `aurora`). The `button` takes one too under `*`, `primaryFill` (`solid`, `gradient`, `glow`). [The sidebar and the nav](docs/sidebar-and-nav.md), [Icon wells and surfaces](docs/icon-wells-and-surfaces.md), [The chart](docs/chart.md), [The canvas](docs/canvas.md) and [The primary button's fill](docs/button.md) list the variables each choice compiles to and the tokens that pin them.

## Outputs

`compileDesign` compiles the design system into the CSS variables, the Nuxt UI colors, the resolved values and the agent context. [Compiler outputs](docs/outputs.md) describes each output.

## The DMS default

The package ships the design system of the DMS in `dms-default/`, a design folder like a project's `design/`:

- The base set holds every Tailwind palette, the fonts, the text scale and weights, the `dms` and `neutral` palettes and the on-media scrims.
- The `theme` contexts hold the surfaces, text, borders, shadows, motion and data palette of light and of dark.
- The `increased` context of `contrast` points the text and border tokens at their `-hc` tokens, the values each theme takes under Increase contrast. A context applies under one axis only, so a value for dark with increased contrast lives in the dark context under its own name.
- `theme.json` points the seven roles at the palettes the dashboard uses, `primary` at `dms` and `secondary` at `violet`.

`dmsDefaultDesign()` reads it and returns what a reader compiles a project with:

- `sources`: the DMS default, which a project's `design/` lies over.
- `formulas`: the variables the DMS derives from the tokens, such as `--ui-primary` from the primary palette.
- `onColours`: the text on each role's solid fill, as the dashboard paints the fills. `--dms-accent-on-fill` sits on the accent fill, and on the gradient the button's `primaryFill` draws over it, and tries the primary 950 mixed with black, then the primary 50. `--ui-on-primary` follows it. `--ui-on-secondary` to `--ui-on-error` each try the role's 950, then its 50. The DMS palettes keep their inks, except red 500, where neither end reads and the ink is black.
- `inputRoles`: the input roles the formulas read, `assistant` following `secondary`.
- `publicFormulas`: the formulas in the contract, such as `--ui-primary`, `--dms-accent-tint` and the `--dms-sidebar-*` colors.
- `choiceFormulas`: the variables of each value of each [named choice](#the-named-choices), by atom, key and value. Every value of a key has its entry.

The DMS default also holds three backdrop blurs and twenty-five gradient images as formulas, which the dashboard reads in place of a blur step or a gradient class, since the design-system lint refuses those. A `dimension` token of a blur's path pins it, and the images follow the roles and the DMS tints. See [Glass and gradients](docs/effects.md).

The result is the second argument of `compileDesign`, as in the [quick start](#quick-start).

A project changes a value of the default with a token of the same path, such as `ui.bg` in its `light` context. It changes a derived variable with a token of its name, such as `ui.primary`, which replaces the formula. It points the assistant at another role in its `theme.json`, `{ "inputRoles": { "assistant": "primary" } }`, without copying a formula.

Each Tailwind palette holds its eleven steps at Tailwind's OKLCH values, declared by `tailwindcss`. A role, an alias or `resolved` can name any of them, and the CSS writes none. Tailwind's `neutral` is `old-neutral`, the name Nuxt UI declares it under for the `neutral` role, because `color.neutral` is the DMS slate.

The text scale has six steps. Each is a size in rem and a line height as a ratio, so both follow the interface scale. At the default scale, the steps are `3xs` 10/14 px, `2xs` 11/16, `xs` 12/16, `md` 13/20, `sm` 14/20 and `base` 16/24. `xs`, `sm` and `base` are Tailwind's, and the CSS declares only the three Tailwind lacks. The weights are `normal` 400, `medium` 500 and `semibold` 600. The radii are Nuxt UI's. `--radius-xs` to `--radius-xl` are 0.5, 1, 1.5, 2 and 3 times `--ui-radius`, declared as variables because Nuxt UI only inlines them into its classes.

A design system sets the width of every border, the pill radius and two more fonts with tokens:

- `border-width.thin` is the width of every border and divider, 1 px by default: `border-thin`, `border-b-thin`, `divide-y-thin`. The bare `border`, `divide-x`, `divide-y` and `ring` classes follow it through `--default-border-width` and `--default-ring-width`. `--border-width-thick`, as `border-thick`, is twice it until a `border-width.thick` token pins it.
- `radius.pill` is the rounding of pills, chips and status dots, `calc(infinity * 1px)` by default: `rounded-pill`. A project that sets it to `0px` squares each element that takes `rounded-pill`.
- `font.data` is the font of KPI values and amounts, and of chart labels when `chart.labelFont` is `data`, as `font-data`. It follows `font.sans` until set.
- `font.label` is the font of small labels, IDs, counts and the eyebrow, as `font-label`. It follows `font.mono` until set.

The data palette, `dms.data.1` to `dms.data.8` (`--dms-data-1` to `--dms-data-8`), holds eight categorical colors for series, segments and tiers, used in that order. Each is at least 3:1 on cards in light and in dark, and the first is the DMS cyan. The on-media scrims are the same in both themes, because a picture is. `--dms-scrim` and `--dms-scrim-strong` veil a picture behind white text and icons, `--dms-on-scrim`. `--dms-scrim-light` backs controls on a picture, with `--dms-on-scrim-light`. `--dms-halo-accent-sm` and `--dms-halo-error-sm` are 3 px halos of the accent and error tints, beside the larger `--dms-halo-accent`.

`color.data.1` to `color.data.8` alias `dms.data.1` to `dms.data.8`, so `--color-data-1` to `--color-data-8` follow the theme and Tailwind names them: `bg-data-3`, `bg-data-3/12`, `text-data-3`, `fill-data-3`. `color.media-overlay` (black) and `color.on-media-overlay` (white) are the media scrims as classes, the same in both themes: `bg-media-overlay/60` and `text-on-media-overlay`. A scrim that fades, at the foot of a photo, is the image `--dms-media-scrim-image` (the overlay at 75 % fading to transparent toward the top), read as `bg-(image:--dms-media-scrim-image)`: the design-system lint refuses a `from-*` stop, so `from-media-overlay/75` is no scrim. `--dms-scrim` and `--dms-scrim-strong` are the overlay at 60 % and 80 %, and `dms.on-scrim` aliases `color.on-media-overlay`, so each value has one source.

`color.brand.claude` (`#d97757`) and `color.brand.openai` (`#10a37f`) are third-party marks, shown in their owner's color, which no role repaints: `text-brand-claude`, `bg-brand-claude/12`. A project adds another mark as `color.brand.<name>`, flagged `public`, in the base tokens of its `design/`. They are not the application's brand, which is the `brand` of `theme.json` and the `primary` role.

Seven shadows are classes besides `--shadow-xs` to `--shadow-xl`:

- The halos are `--shadow-halo-sm` (3 px), `--shadow-halo` (4 px), `--shadow-halo-lg` (6 px) and `--shadow-halo-xl` (8 px), each a halo of the current color at 15 %. `--shadow-glow` is a 6 px glow of the current color. The classes are `shadow-halo-sm`, `shadow-halo`, `shadow-halo-lg`, `shadow-halo-xl` and `shadow-glow`, with a text color. DTCG shadow colors cannot hold `currentColor`, so both are formulas, the same in light and dark.
- `--shadow-edge` and `--shadow-edge-end` are the 2 px edge that a pinned table column casts on the rows scrolling under it, toward the end and toward the start. They are `shadow` tokens, the DMS ink at 6 % in light and black at 40 % in dark.

A few fixed values stay formulas, because no DTCG token holds them exactly. `--ui-radius` is `calc(0.5rem / 1.5)`, a third no decimal writes. The fourth chart color in light mixes amber with white, and the light glows are `none`. The shape of the field warning icon, `--dms-icon-warning-circle`, is not a design value and stays in the dashboard's stylesheet.

## Presets

The package ships six design systems as starting points in `presets/`: `clean`, `editorial`, `brutalist`, `pastel`, `terminal` and `glass`. `DESIGN_PRESETS` lists their ids, `DesignPreset` types them and `designPresetDirectory(preset)` gives the folder of one, which `readDesign` reads and `compileDesign` compiles over the DMS default. [Design presets](docs/presets.md) covers what each one sets, what applying one keeps, the fonts they name and the contrast they pass.

## Import and export

`importTailwind`, `importFigma` and `importTokensStudio` read another tool's design system as a proposal the person checks, and `applyImport` turns it into a design folder. `exportDtcg` and `importDtcg` carry a design system as one DTCG resolver document, and `renderDesignMarkdown` writes the `DESIGN.md` an agent reads. [Import and export a design system](docs/import-export.md) covers each function.

## Make a palette from one color

`generatePalette(color)` returns the eleven steps of a palette, 50 to 950. The color goes unchanged on the step nearest its lightness, so a near-black color lands on 950 and keeps a full palette. The other steps are OKLCH colors with its hue, their chroma lowered where sRGB cannot show them. `parseCssColor(text)` reads a CSS color as a DTCG color.

## Hosted fonts

`HOSTED_FONTS` lists the fonts the DMS hosts with a design system. Each entry gives the family, its Fontsource package and release, the range of its variable `wght` axis, and whether it has italic files. A design system keeps their files in `design/fonts/`, one per subset and style, named `<packageName>-<version>-<subset>-wght-<style>.woff2`, beside the license `<packageName>-<version>-OFL.txt`. `FONT_SUBSETS` gives the `unicode-range` of each subset, `latin` and `latin-ext`.

## Same source, same bytes

The CSS text is a function of the values:

- An sRGB color is an 8-bit hex, or `rgb(r g b / a)` when translucent. Other color spaces use their CSS function.
- A font family is quoted unless CSS reads it as a keyword, such as `sans-serif` or `ui-monospace`.
- A number is its shortest text that reads back as the same number, and a length keeps its unit, `0px` included.
- The declarations of a block are sorted by name, with runs of digits compared as numbers.

## License

[Apache-2.0](./LICENSE)
