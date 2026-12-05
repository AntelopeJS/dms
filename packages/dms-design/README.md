# `@antelopejs/dms-design`

The design system format of the AntelopeJS DMS and its compiler. A design system is a folder of DTCG 2025.10 tokens in a `theme.json` envelope. The compiler turns it into the CSS variables of the dashboard, the Nuxt UI `ui.colors`, resolved values for e-mails and a context for agents.

The package is pure TypeScript: no Vite, no Vue, no DMS runtime. The Vite plugin of the DMS, the `design_*` tools, the assistant and the e-mail build all read design systems through it.

## What it does

- Reads a design folder (`theme.json`, the vision, the DTCG resolver document and its token files) and reports every problem at once, each with its file and path.
- Resolves the tokens for one input: the `theme` axis (`light` or `dark`) and the `contrast` axis (`normal` or `increased`). Design systems stack: the DMS default comes first, and a project's `design/` folder lies over it.
- Compiles the stack to CSS whose text depends on the values alone: the same source gives the same bytes.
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

Every field is optional. Paths are relative to the folder, written plain, without percent-encoding or control characters, and may not leave it, neither through `..` nor through a link: `readDesign` refuses a file whose real path is outside the folder.

| Field | Holds |
| --- | --- |
| `brand.name` | The application's name. |
| `brand.logo` | The logos by slot (`default`, `collapsed`, `favicon`, `email`), each `{ "light": "brand/…", "dark": "brand/…" }`. Logos live in `brand/`; the `email` logo is a PNG or a JPEG. |
| `vision` | A Markdown file of at most 2,000 characters: the brand vision an agent reads before it designs. |
| `resolver` | The DTCG resolver document that lists the token files. |
| `roles` | The palette of each Nuxt UI color role: `primary`, `secondary`, `success`, `info`, `warning`, `error`, `neutral`. A role's palette holds every step from 50 to 950 in light and in dark, since Nuxt UI and the DMS read each one: a missing step is an issue at `roles.<role>`. |
| `inputRoles` | The role each DMS input role follows, such as `{ "assistant": "secondary" }`. The DMS declares its input roles; a design system only points them at one of the seven roles. |
| `components` | The settings of the atoms the design system tunes, by atom and scope. See [Atom settings](#atom-settings). |

```json
{
  "brand": { "name": "Maison Ocre" },
  "vision": "vision.md",
  "resolver": "tokens/design.resolver.json",
  "roles": { "primary": "terracotta" }
}
```

### The resolver

The resolver document follows the DTCG 2025.10 resolver module, `"version": "2025.10"`. Its `sets` apply under every input. Its modifiers are the two axes the DMS compiles, each with exactly these contexts:

- `theme`: `light` and `dark`;
- `contrast`: `normal` and `increased`.

A context may hold no source (`"normal": []`). The `resolutionOrder` lists the sets and the modifiers, in order. Each item is a reference, `{ "$ref": "#/sets/base" }` or `{ "$ref": "#/modifiers/theme" }`, or a set or a modifier written in place with a `type` and a `name`: `{ "type": "set", "name": "brand", "sources": [ … ] }`. Each item written in place has a name of its own, and nothing may reference it. A source, in a set or in a context, is one of:

- inline tokens;
- a token file, `{ "$ref": "base.tokens.json" }`, relative to the resolver document;
- a set, `{ "$ref": "#/sets/base" }`: its sources apply in its place, as if written there;
- any other place of the document, such as `{ "$ref": "#/$defs/brand" }` or `{ "$ref": "#/sets/base/sources/0" }`: the tokens or the source found there.

A pointer is a JSON pointer in its URI fragment form: `#/sets/brand%20colors` names the set `brand colors`, and a key writes `/` as `~1` and `~` as `~0`. `$defs` may hold anything, and only what a reference points at in it is read. A resolver bundled into one file, each token file under `$defs`, reads like the resolver and its files.

The keys beside a `$ref` override the keys of what it references, each key replaced whole. `{ "$ref": "base.tokens.json", "color": { … } }` takes `color` from the reference and every other key from the file: a group beside `$ref` replaces the file's group, it does not merge with it. Beside a reference to a set or a modifier, the keys override its own keys, such as a set's `sources` or a modifier's `default`, and a key that a set or a modifier does not have is refused.

These references are refused where they stand:

- a modifier referenced from a set or a context, and any `resolutionOrder` item, which the resolver module forbids;
- a reference that reaches itself, through other references or by pointing at a place that holds it;
- a pointer to nothing;
- a part of a file, `base.tokens.json#/color`;
- a file outside the folder or on the network, or a file path with a percent-escape or a control character.

Every set and modifier under `sets` and `modifiers` is checked with the references it holds, whether `resolutionOrder` lists it or not, and also where a reference that lists it overrides its sources or contexts.

A design file nests at most 64 levels, a chain of references holds at most 64 references, a chain of token aliases at most 64 aliases, and reading a resolver document expands at most 10000 sources, each reference to a set counting the sources it takes. Past these bounds the reader reports a problem instead of running out of stack or time.

### Tokens

Token files follow the DTCG 2025.10 format, with these limits, since every token must reach the CSS:

- The types are `color`, `dimension`, `fontFamily`, `fontWeight`, `duration`, `cubicBezier`, `number`, `shadow`, `strokeStyle` (a keyword), `border` and `transition`. `typography` and `gradient` have no single CSS value and are refused.
- An alias names a whole token, `{color.clay.800}`, as the `$value` or as a part of a composite value. A `$ref` inside a token (the format's JSON Pointer alias), `$extends` and `$root` are refused.
- A name holds letters, digits, `-` and `_`. A token compiles to the CSS variable of its path, dots turned to dashes: `ui.bg-muted` becomes `--ui-bg-muted`, and `color.terracotta.500` becomes `--color-terracotta-500`, the variable Tailwind and Nuxt UI read for the `terracotta` palette.
- An sRGB color with a `hex` must have components that round to that hex.
- A token without a `$description` takes its nearest group's.

### The DMS extension

A token or a group may hold two keys under `$extensions` `com.antelopejs.dms`:

- `public`: `true` puts the variable in the contract the DMS gives agents and sketches. A sketch receives these variables, the skills and `DESIGN.md` present them, and the sketch validator accepts them; the dashboard keeps every variable. Renaming or removing a public variable is a breaking change.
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

A variable stays public when a later design system sets its value without the flag: a project changes a public value, not the contract. A project's own token joins the contract with `"public": true`.

### Atom settings

`components` tunes a closed list of atoms, each compiled to its Nuxt UI `ui` key. A setting sits under a scope: `*` for every instance, a color role such as `primary`, or a role and a fill such as `primary-solid`. A narrower scope wins over a wider one, and a later design system wins per atom, scope and setting.

| Atom | Scopes | Settings |
| --- | --- | --- |
| `button` | `*`, a role, a role and a fill (`solid`, `outline`, `soft`, `subtle`, `ghost`, `link`) | `padX`, `padY`, `text`, `radius`; `fill` and `color` under `*` |
| `badge` | `*`, a role, a role and a fill (`solid`, `outline`, `soft`, `subtle`) | `padX`, `padY`, `text`, `radius`; `fill` and `color` under `*` |
| `input` | `*` | `padX`, `padY`, `text`, `radius`; `fill` (`outline`, `soft`, `subtle`, `ghost`, `none`) |
| `card` | `*` | `radius` |

Each setting takes a step: `padX` and `padY` a Tailwind spacing step (`3` is `calc(var(--spacing) * 3)`, so it follows the density), `text` a Tailwind text size (`xs` to `xl`), and `radius` `none`, `xs` to `2xl` from the radius scale, or `full`. `fill` and `color` are the variant and the color an instance draws when it names none.

```json
{
  "components": {
    "button": { "*": { "radius": "full" }, "neutral-ghost": { "padX": "2" } },
    "card": { "*": { "radius": "lg" } }
  }
}
```

## Outputs

`compileDesign` compiles the design system into the CSS variables, the Nuxt UI colors, the resolved values and the agent context. [Compiler outputs](docs/outputs.md) describes each output.

## The DMS default

The package ships the design system of the DMS in `dms-default/`, a design folder like a project's `design/`:

- the base set holds every Tailwind palette, the fonts, the text scale and weights, the `dms` and `neutral` palettes and the on-media scrims;
- the `theme` contexts hold the surfaces, text, borders, shadows, motion and data palette of light and of dark;
- the `increased` context of `contrast` points the text and border tokens at their `-hc` tokens, the values each theme takes under Increase contrast: a context applies under one axis only, so a value for dark with increased contrast lives in the dark context under its own name;
- `theme.json` points the seven roles at the palettes the dashboard uses, `primary` at `dms` and `secondary` at `violet`.

`dmsDefaultDesign()` reads it and returns what a reader compiles a project with:

- `sources`: the DMS default, which a project's `design/` lies over;
- `formulas`: the variables the DMS derives from the tokens, such as `--ui-primary` from the primary palette;
- `onColours`: the text on each role's solid fill, as the dashboard paints the fills: `--dms-accent-on-fill` on the accent fill, which `--ui-on-primary` follows, and `--ui-on-secondary` to `--ui-on-error`, each trying the role's 950 (for primary, its 950 mixed with black) and then its 50. The DMS palettes keep their inks, except red 500, where neither end reads and the ink is black;
- `inputRoles`: the input roles the formulas read, `assistant` following `secondary`;
- `publicFormulas`: the formulas in the contract, such as `--ui-primary` and `--dms-accent-tint`.

The result is the second argument of `compileDesign`, as in the [quick start](#quick-start).

A project changes a value of the default with a token of the same path, such as `ui.bg` in its `light` context, and a derived variable with a token of its name, such as `ui.primary`, which replaces the formula. It points the assistant at another role in its `theme.json`, `{ "inputRoles": { "assistant": "primary" } }`, without copying a formula.

Each Tailwind palette holds its eleven steps at Tailwind's OKLCH values, declared by `tailwindcss`, so a role, an alias or `resolved` can name any of them while the CSS writes none. Tailwind's `neutral` is `old-neutral`, the name Nuxt UI declares it under for the `neutral` role, since `color.neutral` is the DMS slate.

The text scale has six steps, each a size in rem and a line height as a ratio, so both follow the interface scale: `3xs` 10/14 px, `2xs` 11/16, `xs` 12/16, `md` 13/20, `sm` 14/20 and `base` 16/24 at the default scale. `xs`, `sm` and `base` are Tailwind's, and the CSS declares only the three Tailwind lacks. The weights are `normal` 400, `medium` 500 and `semibold` 600. The radii are Nuxt UI's: `--radius-xs` to `--radius-xl` are 0.5, 1, 1.5, 2 and 3 times `--ui-radius`, declared as variables since Nuxt UI only inlines them into its classes.

The data palette, `dms.data.1` to `dms.data.8` (`--dms-data-1` to `--dms-data-8`), holds eight categorical colors for series, segments and tiers, used in that order. Each is at least 3:1 on cards in light and in dark, and the first is the DMS cyan. The on-media scrims are the same in both themes, since a picture is: `--dms-scrim` and `--dms-scrim-strong` veil a picture behind white text and icons, `--dms-on-scrim`, and `--dms-scrim-light` backs controls on a picture, with `--dms-on-scrim-light`. `--dms-halo-accent-sm` and `--dms-halo-error-sm` are 3 px halos of the accent and error tints, beside the larger `--dms-halo-accent`.

A few fixed values stay formulas, because no DTCG token holds them exactly: `--ui-radius` is `calc(0.5rem / 1.5)`, a third no decimal writes, the fourth chart color in light mixes amber with white, and the light glows are `none`. The shape of the field warning icon, `--dms-icon-warning-circle`, is not a design value and stays in the dashboard's stylesheet.

## Import and export

`importTailwind`, `importFigma` and `importTokensStudio` read another tool's design system as a proposal the person checks, and `applyImport` turns it into a design folder. `exportDtcg` and `importDtcg` carry a design system as one DTCG resolver document, and `renderDesignMarkdown` writes the `DESIGN.md` an agent reads. [Import and export a design system](docs/import-export.md) covers each function.

## Make a palette from one color

`generatePalette(color)` returns the eleven steps of a palette, 50 to 950. The color goes unchanged on the step nearest its lightness, so a near-black color lands on 950 and keeps a full palette. The other steps are OKLCH colors with its hue, their chroma lowered where sRGB cannot show them. `parseCssColor(text)` reads a CSS color as a DTCG color.

## Hosted fonts

`HOSTED_FONTS` lists the fonts the DMS hosts with a design system: the family, its Fontsource package and release, the range of its variable `wght` axis, and whether it has italic files. A design system keeps their files in `design/fonts/`, one per subset and style, named `<packageName>-<version>-<subset>-wght-<style>.woff2`, beside the license `<packageName>-<version>-OFL.txt`. `FONT_SUBSETS` gives the `unicode-range` of each subset, `latin` and `latin-ext`.

## Same source, same bytes

The CSS text is a function of the values:

- an sRGB color is an 8-bit hex, or `rgb(r g b / a)` when translucent; other color spaces use their CSS function;
- a font family is quoted unless CSS reads it as a keyword, such as `sans-serif` or `ui-monospace`;
- a number is its shortest text that reads back as the same number, and a length keeps its unit, `0px` included;
- the declarations of a block are sorted by name, runs of digits compared as numbers.

## License

[Apache-2.0](./LICENSE)
