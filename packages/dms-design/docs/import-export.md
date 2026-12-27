---
title: "Import and export a design system"
description: "Read a Tailwind theme, Figma variables or a Tokens Studio export as a proposal, apply it as a design folder, and export a design system as DTCG and as a DESIGN.md for agents."
mode: reference
---

## Import from another tool

Each import reads one format and returns a proposal, which the person checks before anything is written. The proposal is plain JSON:

- `rows`: each named value of the source, with its value in each context (`base`, `light`, `dark`, `light-increased`, and `dark-increased`), the place proposed for it, and a `confidence` from 0 to 1. A place is a palette step, `color.<palette>.<step>`, or a variable the DMS reads, such as `ui.bg` or `radius.md`. A row without a place is left out, unless the person gives it one or a role reads its color.
- `roles`: the palette each role follows. It is a palette of the import, or a palette generated from the color of a row.
- `leftovers`: each value that cannot become a token, with its `kind` and its reason.

| Function | Reads |
| --- | --- |
| `importTailwind(css)` | A Tailwind theme in CSS: its `@theme` blocks, and the `:root` and `.dark` custom properties that shadcn/ui writes. |
| `importFigma(files)` | Figma variables: the native export with one file per mode, the single-file export of a plugin, or the REST API files named `<collection>.<mode>.json`. |
| `importTokensStudio(text)` | A Tokens Studio export, in its DTCG form or its legacy form. |

An import throws a `DesignError` for a source over 16,000,000 characters or nested more than 64 levels deep, and `applyImport` throws one for a token path of more than 64 names. A value becomes a leftover when it passes through more than 64 aliases, nests more than 64 parentheses, follows more than 64 references, or expands to more than 1024 characters.

An import reads no gradient: a gradient a Figma or Tokens Studio file holds becomes a leftover, since a stop list needs positions a person chooses. Write the `gradient` token by hand. `exportDtcg` and `importDtcg` carry a `gradient` token as they carry any other.

Names map onto the DMS variables through a table when the source follows shadcn/ui, Material 3, or iOS, at confidence 1. Other names get a guess from their words, at confidence 0.7 at most. Light, dark, and the high-contrast modes become contexts. A Figma mode that has no DMS context, such as medium contrast or another color theme, is a leftover. So is a value of a Tailwind theme under a media query other than `prefers-color-scheme`, or under a `@variant` other than `dark`.

`applyImport(proposal, current)` returns the files of the design system that the proposal describes: `theme.json`, `tokens/design.resolver.json`, and the token files that the resolver lists. It replaces the roles and the tokens of `current`, and keeps every other field of its `theme.json`: the brand, the vision, the color modes, the input roles, the component settings, and the extensions. It throws a `DesignError` when the result does not compile over the DMS default, as the dashboard compiles it.

Each role gets its palette by one of these rules:

- A role given one color gets a palette generated from that color and named after the role.
- A role on an imported palette that lacks steps gets the missing steps from the given ones. A step between two given steps takes a lightness, a chroma, and a hue between theirs. A step past the lightest or the darkest given step follows the generated curve from it, so lightness still falls from 50 to 950.
- An imported `neutral` palette replaces the DMS `neutral`, and `old-neutral`, which the neutral role reads, follows it.

The variable of a role, such as `ui.primary`, holds the role's color in light, or in dark when the source gives the color only there. A source with one mode counts as light. Dark follows the palette through the DMS formulas.

`summarizeImport(proposal)` counts the values on each tier. `reviewImport(proposal)` lists what would look wrong once the proposal is applied: no primary, no dark values, a role color that is almost white or almost black, translucent text, or a font that arrives without its files.

```ts
import { applyImport, importTailwind, reviewImport } from "@antelopejs/dms-design";

const proposal = importTailwind(":root { --primary: oklch(0.205 0 0); }");
console.log(reviewImport(proposal));
const files = applyImport(proposal);
console.log(Object.keys(files));
```

## Export

`exportDtcg(read)` returns the design system as one DTCG 2025.10 resolver document. Each token file sits under `$defs`. `theme.json`, the vision, and the path of the resolver sit under `$extensions["com.antelopejs.dms"]`. The document names the logos and does not carry their files. `importDtcg(text)` returns the files of such a document as they were exported. It also reads the resolver document of another tool, which becomes the resolver of the design.

`renderDesignMarkdown(compiled, sections)` returns the `DESIGN.md` an agent reads, from a compiled design system. It holds the `context` of the design, then the names of its `publicVariables`, grouped by what they style, without values. No other variable appears. Each Markdown section in `sections` comes after the variables and before the closing line. The DMS adds its component registry there.
