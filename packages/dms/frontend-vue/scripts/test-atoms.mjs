import assert from "node:assert/strict";
import { join } from "node:path";
import {
  atomComponents,
  atomKeys,
  cardFramesOutsideAtom,
  undocumentedAtomKeys,
} from "./check-atoms.mjs";

const layersDir = "/layers";
const cardAtom = join(layersDir, "dms-ui/app/build/atoms/card.ts");

assert.deepEqual(
  cardFramesOutsideAtom({
    layersDir,
    sources: [
      { file: cardAtom, source: `root: "dms-card", "dms-card--selected"` },
      {
        file: join(layersDir, "dms-ui/app/components/Tile.vue"),
        source: `<div class="dms-card p-2" /><a :class="'dms-card--interactive'" />`,
      },
      {
        file: join(layersDir, "dms-ui/app/components/Other.vue"),
        source: `rounded-(--dms-radius-card) dms-cards x-dms-card --dms-card-gap`,
      },
    ],
  }),
  [
    "dms-ui/app/components/Tile.vue:dms-card",
    "dms-ui/app/components/Tile.vue:dms-card--interactive",
  ],
  "A dms-card class outside the card atom is found, a token or a longer name is not",
);

assert.deepEqual(
  atomKeys(
    `export const DMS_ATOMS = { badge: { root: "base" }, tableTabs: {} } as const satisfies Record<string, DmsAtom>;`,
  ),
  ["badge", "tableTabs"],
  "Read the keys through as const and satisfies",
);

assert.deepEqual(
  [
    ...atomComponents(
      `export const DMS_ATOMS = { badge: { components: ["UBadge", "DmsStatusPill"], root: "base" }, bare: { root: "x" }, tableTabs: {} } as const satisfies Record<string, DmsAtom>;`,
    ),
  ],
  [
    ["badge", ["UBadge", "DmsStatusPill"]],
    ["bare", []],
    ["tableTabs", []],
  ],
  "Read the components of each atom, none for an atom that lists no components",
);

assert.deepEqual(
  undocumentedAtomKeys(
    ["badge", "tableTabs", "card"],
    "| `badge` | pills |\n| `tableMenu`, `tableTabs` | tabs |\n`card` is named in prose only\n",
  ),
  ["card"],
  "A key is documented by a table row naming it in its first column",
);
