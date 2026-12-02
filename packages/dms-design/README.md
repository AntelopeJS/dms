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

## Outputs

`compileDesign(sources, { formulas, onColours, inputRoles, publicFormulas })` returns:

- `css`: the tokens of the sets in `@layer theme` on `:root, :host`, then one block per context in `@layer dms`: `:root`, `.dark`, `:root.dms-increase-contrast` and `:root.dms-increase-contrast.dark, .dms-increase-contrast .dark`. A token sits in the block of the context that declares it, a formula in its own block, and either again in a later block wherever the cascade would give another value, so a `.dark` set on a part of the page gets its own values. A token another package declares, `declaredBy`, is left out.
- `uiColors`: the palette of each role, the later source winning, for the Nuxt UI app config.
- `inputRoles`: the role each input role follows.
- `resolved`: the value the CSS gives each variable in `light` and in `dark`, at normal contrast, for targets that run no CSS variables, such as e-mails. It holds the tokens, the palette steps of each role as Nuxt UI names them (`--ui-color-primary-400`, the `neutral` role read from the `old-neutral` palette as Nuxt UI reads it), and the formulas no token replaces, once their `var()` references resolve and their `color-mix(in srgb, …)` are computed. A formula that reads a variable no source declares, or mixes in another space, has no value here.

  Every color is sRGB, `#rrggbb` or `rgba(r, g, b, a)`: e-mail clients read no other color syntax reliably, and in Gmail an `oklch()` in an inline style drops every inline style of its element. A color of another space gives its `hex` fallback when it has one, or else its CSS Color 4 conversion, clipped to the sRGB gamut.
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

## Import a design system from another tool

Each import reads one format and returns a proposal for the person to check before anything is written. The proposal is plain JSON:

- `rows`: each named value of the source, with its value in each context (`base`, `light`, `dark`, `light-increased`, `dark-increased`), the place proposed for it and a `confidence` from 0 to 1. A place is a palette step, `color.<palette>.<step>`, or a variable the DMS reads, such as `ui.bg` or `radius.md`. A row without a place is left out unless the person maps it.
- `roles`: the palette each role follows, a palette of the import or one generated from a row's color.
- `leftovers`: each value that cannot become a token, with its `kind` and its reason.

| Function | Reads |
| --- | --- |
| `importTailwind(css)` | A Tailwind theme in CSS: its `@theme` blocks, and the `:root` and `.dark` custom properties that shadcn/ui writes. |
| `importFigma(files)` | Figma variables: the native export, one file per mode; a plugin's single-file export; the REST API files named `<collection>.<mode>.json`. |
| `importTokensStudio(text)` | A Tokens Studio export, in its DTCG form or its legacy form. |

A source over 16,000,000 characters, nesting past 64 levels or a written token path past 64 names is a `DesignError`; past 64 aliases, nested parentheses or expanded references, or 1024 expanded characters, a value is a leftover. Names map onto the DMS variables through a table when the source follows shadcn/ui, Material 3 or iOS, at confidence 1. Other names get a guess from their words, at 0.7 at most. Light, dark and the high-contrast modes become contexts. A Figma mode the DMS has no context for, such as medium contrast or another color theme, is a leftover.

`applyImport(proposal, current)` returns the files of the design system the proposal describes: `theme.json`, `tokens/design.resolver.json` and the token files the resolver lists. It keeps the brand, the vision and the input roles of `current`, and throws a `DesignError` when the result does not compile over the DMS default, as the dashboard compiles it. A role given one color gets a palette named after the role. A role on an imported palette that lacks steps gets them generated from its given step nearest 500. An imported `neutral` palette becomes `old-neutral`, the one the neutral role reads. The role's variable, such as `ui.primary`, is that color in light, or in dark when the source gives it only there; a source with one mode counts as light. Dark follows the palette through the DMS formulas.

`summarizeImport(proposal)` counts the values on each tier. `reviewImport(proposal)` lists what would look wrong once applied: no primary, no dark values, a role color that is almost white or almost black, translucent text, or a font that arrives without its files.

```ts
import { applyImport, importTailwind, reviewImport } from "@antelopejs/dms-design";

const proposal = importTailwind(":root { --primary: oklch(0.205 0 0); }");
console.log(reviewImport(proposal));
const files = applyImport(proposal);
console.log(Object.keys(files));
```

## Make a palette from one color

`generatePalette(color, step?)` returns the eleven steps of a palette, 50 to 950. The color goes unchanged on `step` when given, else on the step nearest its lightness, so a near-black color lands on 950 and keeps a full palette. The other steps are OKLCH colors with its hue, their chroma lowered where sRGB cannot show them. `parseCssColor(text)` reads a CSS color as a DTCG color.

## Export a design system

`exportDtcg(read)` returns the design system as one DTCG 2025.10 resolver document. Each token file sits under `$defs`, and `theme.json`, the vision and the resolver's path sit under `$extensions["com.antelopejs.dms"]`. Logos are named, not carried. `importDtcg(text)` returns the files of such a document as they were exported, or takes another tool's resolver document as the design's resolver.

`renderDesignMarkdown(compiled)` returns the `DESIGN.md` an agent reads, from a compiled design system: its `context`, then the names of its `publicVariables`, grouped by what they style, without values. No other variable appears.

## Same source, same bytes

The CSS text is a function of the values:

- an sRGB color is an 8-bit hex, or `rgb(r g b / a)` when translucent; other color spaces use their CSS function;
- a font family is quoted unless CSS reads it as a keyword, such as `sans-serif` or `ui-monospace`;
- a number is its shortest text that reads back as the same number, and a length keeps its unit, `0px` included;
- the declarations of a block are sorted by name, runs of digits compared as numbers.

## License

[Apache-2.0](./LICENSE)
