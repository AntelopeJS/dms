---
title: "The resolver"
description: "The DTCG resolver document of a design system: the two modifiers the DMS compiles and their contexts, the sources a set or a context holds, the references it refuses and the bounds of the reader."
mode: reference
---

The resolver document follows the DTCG 2025.10 resolver module, `"version": "2025.10"`. Its `sets` apply under every input. Its modifiers are the two axes the DMS compiles, each with exactly these contexts:

- `theme`: `light` and `dark`
- `contrast`: `normal` and `increased`

A design system whose `theme.json` lists one mode in `colorModes` may leave the other out of its `theme` modifier. It declares that mode alone, or `light` and `dark`. A `theme` modifier that declares only the other mode is an issue at `modifiers.theme.contexts`. A system that lists both modes, or none, declares both, and `contrast` always declares both contexts.

A context may hold no source (`"normal": []`). The `resolutionOrder` lists the sets and the modifiers, in order. Each item is either a reference, such as `{ "$ref": "#/sets/base" }` or `{ "$ref": "#/modifiers/theme" }`, or a set or a modifier written in place with a `type` and a `name`, such as `{ "type": "set", "name": "brand", "sources": [ … ] }`. Each item written in place has a name of its own, and nothing may reference it. A source, in a set or in a context, is one of these:

- Inline tokens.
- A token file, `{ "$ref": "base.tokens.json" }`, relative to the resolver document.
- A set, `{ "$ref": "#/sets/base" }`. Its sources apply in its place, as if written there.
- Any other place of the document, such as `{ "$ref": "#/$defs/brand" }` or `{ "$ref": "#/sets/base/sources/0" }`. The tokens or the source found there apply.

A pointer is a JSON pointer in its URI fragment form. `#/sets/brand%20colors` names the set `brand colors`, and a key writes `/` as `~1` and `~` as `~0`. `$defs` may hold anything, and only what a reference points at in it is read. A resolver bundled into one file, each token file under `$defs`, reads like the resolver and its files.

The keys beside a `$ref` override the keys of what it references, each key replaced whole. `{ "$ref": "base.tokens.json", "color": { … } }` takes `color` from the reference and every other key from the file. A group beside `$ref` replaces the file's group and does not merge with it. Beside a reference to a set or a modifier, the keys override its own keys, such as a set's `sources` or a modifier's `default`. A key that the set or the modifier does not have is refused.

These references are refused where they stand:

- A reference to a modifier from a set or a context, and a reference to any `resolutionOrder` item. The resolver module forbids both.
- A reference that reaches itself, through other references or by pointing at a place that holds it.
- A pointer to nothing.
- A part of a file, `base.tokens.json#/color`.
- A file outside the folder or on the network, or a file path with a percent-escape or a control character.

Every set and modifier under `sets` and `modifiers` is checked with the references it holds, whether `resolutionOrder` lists it or not, and also where a reference that lists it overrides its sources or contexts.

The reader has these bounds:

- A design file nests at most 64 levels.
- A chain of references holds at most 64 references, and a chain of token aliases at most 64 aliases.
- Reading a resolver document expands at most 10,000 sources. Each reference to a set counts the sources it takes.

Past a bound, the reader reports a problem instead of running out of stack or time.
