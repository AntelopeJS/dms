import {
  compileDesign,
  dmsDefaultDesign,
  parseDesign,
} from "@antelopejs/dms-design";
import { expect, it } from "vitest";
import { designHealth } from "../layers/dms-ui/app/entries/utils/designHealth";
import { patchOf } from "../layers/dms-ui/app/entries/utils/designSystemEdits";

const RESOLVER = {
  version: "2025.10",
  sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
  modifiers: {
    theme: {
      default: "light",
      contexts: {
        light: [{ $ref: "light.tokens.json" }],
        dark: [{ $ref: "dark.tokens.json" }],
      },
    },
  },
  resolutionOrder: [{ $ref: "#/sets/base" }, { $ref: "#/modifiers/theme" }],
};

/** The design system the editor writes when `palette` is picked for the neutral. */
function neutralDesign(palette: string) {
  const { theme, tokens } = patchOf({ kind: "neutral", palette });
  const files = new Map(
    Object.entries({
      "theme.json": {
        resolver: "tokens/design.resolver.json",
        roles: theme?.roles,
      },
      "tokens/design.resolver.json": RESOLVER,
      "tokens/base.tokens.json": {},
      "tokens/light.tokens.json": tokens?.light,
      "tokens/dark.tokens.json": tokens?.dark,
    }).map(([file, json]) => [file, JSON.stringify(json)]),
  );
  const source = parseDesign((file) => files.get(file));
  if (!source) throw new Error(`the ${palette} design does not parse`);
  const dms = dmsDefaultDesign();
  return compileDesign([...dms.sources, source], dms);
}

it.each([
  "neutral",
  "slate",
  "gray",
  "zinc",
  "stone",
  "mauve",
  "olive",
  "mist",
  "taupe",
])(
  "keeps every text at AA on the %s neutral, as on the DMS default (fails when a text takes a step too close to its surface)",
  (palette) => {
    const { resolved, increasedContrast, colorModes } = neutralDesign(palette);
    const findings = designHealth({
      colorModes,
      values: { ...resolved, increasedContrast },
      canvasValues: resolved,
      ownInks: new Set(),
      computedInks: undefined,
      issues: [],
      warnings: [],
      designProblem: undefined,
    });

    expect(findings).toEqual([]);
  },
);
