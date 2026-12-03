---
title: "Import and export a design system"
description: "Read a Tailwind theme, Figma variables or a Tokens Studio export as a proposal, apply it as a design folder, and export a design system as DTCG and as a DESIGN.md for agents."
mode: reference
---

## Import from another tool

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

`applyImport(proposal, current)` returns the files of the design system the proposal describes: `theme.json`, `tokens/design.resolver.json` and the token files the resolver lists. It keeps the brand, the vision and the input roles of `current`, and throws a `DesignError` when the result does not compile over the DMS default, as the dashboard compiles it. A role given one color gets a palette named after the role. A role on an imported palette that lacks steps gets them generated from the given ones: a step between two given steps takes its lightness, chroma and hue between theirs, and a step past the lightest or darkest given step follows the generated curve from it, so lightness still falls from 50 to 950. An imported `neutral` palette replaces the DMS `neutral`, and `old-neutral`, which the neutral role reads, follows it. The role's variable, such as `ui.primary`, is that color in light, or in dark when the source gives it only there; a source with one mode counts as light. Dark follows the palette through the DMS formulas.

`summarizeImport(proposal)` counts the values on each tier. `reviewImport(proposal)` lists what would look wrong once applied: no primary, no dark values, a role color that is almost white or almost black, translucent text, or a font that arrives without its files.

```ts
import { applyImport, importTailwind, reviewImport } from "@antelopejs/dms-design";

const proposal = importTailwind(":root { --primary: oklch(0.205 0 0); }");
console.log(reviewImport(proposal));
const files = applyImport(proposal);
console.log(Object.keys(files));
```

## Export

`exportDtcg(read)` returns the design system as one DTCG 2025.10 resolver document. Each token file sits under `$defs`, and `theme.json`, the vision and the resolver's path sit under `$extensions["com.antelopejs.dms"]`. Logos are named, not carried. `importDtcg(text)` returns the files of such a document as they were exported, or takes another tool's resolver document as the design's resolver.

`renderDesignMarkdown(compiled, sections)` returns the `DESIGN.md` an agent reads, from a compiled design system: its `context`, then the names of its `publicVariables`, grouped by what they style, without values. No other variable appears. Each Markdown section in `sections` comes after the variables, before the closing line: the DMS adds its component registry there.
