# `@antelopejs/dms-design`

The design system format of the AntelopeJS DMS and its compiler. A design system is a folder of DTCG 2025.10 tokens in a `theme.json` envelope. The compiler turns it into the CSS variables of the dashboard, the Nuxt UI `ui.colors`, resolved values for e-mails and a context for agents.

The package is pure TypeScript: no Vite, no Vue, no DMS runtime. The Vite plugin of the DMS, the `design_*` tools, the assistant and the e-mail build all read design systems through it.

## What it does

- Reads a design folder (`theme.json`, the vision, the DTCG resolver document and its token files) and reports every problem at once, each with its file and path.
- Resolves the tokens for one input: the `theme` axis (`light` or `dark`) and the `contrast` axis (`normal` or `increased`). Design systems stack: the DMS default comes first, and a project's `design/` folder lies over it.
- Compiles the stack to CSS whose text depends on the values alone: the same source gives the same bytes.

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
| `roles` | The palette of each Nuxt UI color role: `primary`, `secondary`, `success`, `info`, `warning`, `error`, `neutral`. |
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

## Outputs

`compileDesign(sources, { formulas, inputRoles })` returns:

- `css`: the tokens of the sets in `@layer theme` on `:root, :host`, then one block per context in `@layer dms`: `:root`, `.dark`, `:root.dms-increase-contrast` and `:root.dms-increase-contrast.dark, .dms-increase-contrast .dark`. A token sits in the block of the context that declares it, a formula in its own block, and either again in a later block wherever the cascade would give another value, so a `.dark` set on a part of the page gets its own values.
- `uiColors`: the palette of each role, the later source winning, for the Nuxt UI app config.
- `inputRoles`: the role each input role follows.
- `resolved`: the value the CSS gives each token variable in `light` and in `dark`, at normal contrast.
- `context`: Markdown for an agent's design context, with the brand name, the vision in a fence and the roles.

`formulas` adds CSS declarations per block, such as `--ui-primary: var(--ui-color-primary-700)`. A formula holds in its block and in the blocks that inherit from it, as `.dark` inherits from `:root`. `inputRoles` declares the input roles the formulas read, each with its default role. A formula reads one where it reads a role, `var(--ui-color-assistant-600)`, and the compiler writes the role it follows, `var(--ui-color-secondary-600)`.

`resolveDesign(sources, input)` returns the tokens the resolver gives one input, each with its type, value, CSS variable and CSS text: a token set only in `light` is not among the dark ones.

### What each context holds

`:root` holds the light theme at normal contrast, and every other block inherits from it. In each context, a variable takes the first of:

1. the token the resolver gives that context;
2. the DMS formula of that context, its own or the one it inherits;
3. the token that `:root` holds, from `light` or from `normal` contrast.

So a token set only in `light` replaces a formula in light, also at increased contrast, and dark keeps the formula: the compiler writes the formula again in `.dark`. A token set only in `light` for a variable without a formula holds in dark too, as the durations of the DMS default do, and `resolved.dark` reports it. A token set only in `dark` or at `increased` contrast never reaches light or normal contrast.

## The DMS default

The package ships the design system of the DMS in `dms-default/`, a design folder like a project's `design/`:

- the base set holds the fonts and the `dms` and `neutral` palettes;
- the `theme` contexts hold the surfaces, text, borders, shadows and motion of light and of dark;
- the `increased` context of `contrast` points the text and border tokens at their `-hc` tokens, the values each theme takes under Increase contrast: a context applies under one axis only, so a value for dark with increased contrast lives in the dark context under its own name;
- `theme.json` points the seven roles at the palettes the dashboard uses, `primary` at `dms` and `secondary` at `violet`.

`dmsDefaultDesign()` reads it and returns what a reader compiles a project with:

- `sources`: the DMS default, which a project's `design/` lies over;
- `formulas`: the variables the DMS derives from the tokens, such as `--ui-primary` from the primary palette;
- `inputRoles`: the input roles the formulas read, `assistant` following `secondary`.

The result is the second argument of `compileDesign`, as in the [quick start](#quick-start).

A project changes a value of the default with a token of the same path, such as `ui.bg` in its `light` context, and a derived variable with a token of its name, such as `ui.primary`, which replaces the formula. It points the assistant at another role in its `theme.json`, `{ "inputRoles": { "assistant": "primary" } }`, without copying a formula.

A few fixed values stay formulas, because no DTCG token holds them exactly: `--ui-radius` is `calc(0.5rem / 1.5)`, a third no decimal writes, the fourth chart color in light mixes amber with white, and the light glows are `none`. The shape of the field warning icon, `--dms-icon-warning-circle`, is not a design value and stays in the dashboard's stylesheet.

## Same source, same bytes

The CSS text is a function of the values:

- an sRGB color is an 8-bit hex, or `rgb(r g b / a)` when translucent; other color spaces use their CSS function;
- a font family is quoted unless CSS reads it as a keyword, such as `sans-serif` or `ui-monospace`;
- a number is its shortest text that reads back as the same number, and a length keeps its unit, `0px` included;
- the declarations of a block are sorted by name, runs of digits compared as numbers.

## License

[Apache-2.0](./LICENSE)
