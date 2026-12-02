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
import { compileDesign, readDesign } from "@antelopejs/dms-design";

const project = readDesign("design");
const compiled = compileDesign(project === undefined ? [] : [project]);

console.log(compiled.css);
console.log(compiled.uiColors.primary);
console.log(compiled.resolved.dark["--ui-bg"]);
```

`readDesign` returns `undefined` for a folder without `theme.json`. It throws a `DesignError` whose `issues` list each problem with its `file`, `path` and `message`.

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

### Tokens

Token files follow the DTCG 2025.10 format, with these limits, since every token must reach the CSS:

- The types are `color`, `dimension`, `fontFamily`, `fontWeight`, `duration`, `cubicBezier`, `number`, `shadow`, `strokeStyle` (a keyword), `border` and `transition`. `typography` and `gradient` have no single CSS value and are refused.
- An alias names a whole token, `{color.clay.800}`, as the `$value` or as a part of a composite value. A `$ref` inside a token (the format's JSON Pointer alias), `$extends` and `$root` are refused.
- A name holds letters, digits, `-` and `_`. A token compiles to the CSS variable of its path, dots turned to dashes: `ui.bg-muted` becomes `--ui-bg-muted`, and `color.terracotta.500` becomes `--color-terracotta-500`, the variable Tailwind and Nuxt UI read for the `terracotta` palette.
- An sRGB color with a `hex` must have components that round to that hex.

## Outputs

`compileDesign(sources, { formulas, inputRoles })` returns:

- `css`: the tokens of the sets in `@layer theme` on `:root, :host`, then one block per context in `@layer dms`: `:root`, `.dark`, `:root.dms-increase-contrast` and `:root.dms-increase-contrast.dark, .dms-increase-contrast .dark`. A token sits in the block of the context that declares it, and again in a later block wherever the cascade would give another value, so a `.dark` set on a part of the page gets its own values.
- `uiColors`: the palette of each role, the later source winning, for the Nuxt UI app config.
- `inputRoles`: the role each input role follows.
- `resolved`: the CSS value of each token variable in `light` and in `dark`, at normal contrast.
- `context`: Markdown for an agent's design context, with the brand name, the vision in a fence and the roles.

`formulas` adds CSS declarations per block, such as `--ui-primary: var(--ui-color-primary-700)`. A token of the same variable replaces its formula in the blocks where the token applies. `inputRoles` declares the input roles the formulas read, each with its default role. A formula reads one where it reads a role, `var(--ui-color-assistant-600)`, and the compiler writes the role it follows, `var(--ui-color-secondary-600)`.

`resolveDesign(sources, input)` returns the resolved tokens for one input, each with its type, value, CSS variable and CSS text.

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

Names map onto the DMS variables through a table when the source follows shadcn/ui, Material 3 or iOS, at confidence 1. Other names get a guess from their words, at 0.7 at most. Light, dark and the high-contrast modes become contexts. A Figma mode the DMS has no context for, such as medium contrast or another color theme, is a leftover.

`applyImport(proposal, current)` returns the files of the design system the proposal describes: `theme.json`, `tokens/design.resolver.json` and the token files the resolver lists. It keeps the brand, the vision and the input roles of `current`, and throws a `DesignError` when the result does not compile. A role given one color gets a palette named after the role. The role's variable, such as `ui.primary`, is that color in the context it comes from, light unless the source gives only dark. Dark follows the palette through the DMS formulas.

`summarizeImport(proposal)` counts the values on each tier. `reviewImport(proposal)` lists what would look wrong once applied: no primary, no dark values, a role color that is almost white or almost black, translucent text, or a font that arrives without its files.

```ts
import { applyImport, importTailwind, reviewImport } from "@antelopejs/dms-design";

const proposal = importTailwind(":root { --primary: oklch(0.205 0 0); }");
console.log(reviewImport(proposal));
const files = applyImport(proposal);
console.log(Object.keys(files));
```

## Make a palette from one color

`generatePalette(color)` returns the eleven steps of a palette, 50 to 950. The color goes unchanged on the step nearest its lightness, so a near-black color lands on 950 and keeps a full palette. The other steps are OKLCH colors with its hue, their chroma lowered where sRGB cannot show them. `parseCssColor(text)` reads a CSS color as a DTCG color.

## Export a design system

`exportDtcg(read)` returns the design system as one DTCG 2025.10 resolver document. Each token file sits under `$defs`, and `theme.json`, the vision and the resolver's path sit under `$extensions["com.antelopejs.dms"]`. Logos are named, not carried. `importDtcg(text)` returns the files of such a document as they were exported, or takes another tool's resolver document as the design's resolver.

`renderDesignMarkdown(sources, publicVariables)` returns the `DESIGN.md` an agent reads: the brand, the vision, the palette of each role and the public variables, names without values. Only the variables in `publicVariables` appear.

## Same source, same bytes

The CSS text is a function of the values:

- an sRGB color is an 8-bit hex, or `rgb(r g b / a)` when translucent; other color spaces use their CSS function;
- a font family is quoted unless CSS reads it as a keyword, such as `sans-serif` or `ui-monospace`;
- a number is its shortest text that reads back as the same number, and a length keeps its unit, `0px` included;
- the declarations of a block are sorted by name, runs of digits compared as numbers.

## License

[Apache-2.0](./LICENSE)
