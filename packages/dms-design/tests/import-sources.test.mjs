import assert from "node:assert/strict";
import test from "node:test";
import {
  importTailwind,
  applyImport,
  LEFTOVER_KINDS,
  reviewImport,
  summarizeImport,
} from "../dist/index.js";
import { IMPORT_SOURCES } from "./helpers/import-sources.mjs";

const TIERS = {
  "Tailwind 4.3.5 default theme": {
    values: 423,
    palette: 286,
    role: 0,
    token: 103,
    unmapped: 0,
    leftovers: { "not-a-token": 8, unit: 7, invalid: 15, reference: 4 },
  },
  "shadcn/ui neutral (Tailwind v4)": {
    values: 98,
    palette: 0,
    role: 2,
    token: 17,
    unmapped: 44,
    leftovers: { binding: 32, formula: 3 },
  },
  "Figma native export, 8 modes": {
    values: 112,
    palette: 0,
    role: 2,
    token: 28,
    unmapped: 26,
    leftovers: { "no-context": 28, "alternative-theme": 28 },
  },
  "Figma native export, 4 modes with IC": {
    values: 52,
    palette: 0,
    role: 0,
    token: 12,
    unmapped: 36,
    leftovers: { type: 4 },
  },
  "Figma plugin export, Harbor": {
    values: 14,
    palette: 0,
    role: 2,
    token: 7,
    unmapped: 3,
    leftovers: { invalid: 2 },
  },
  "Figma plugin export, Lantern": {
    values: 7,
    palette: 0,
    role: 0,
    token: 2,
    unmapped: 4,
    leftovers: { invalid: 1 },
  },
  "Figma REST API 2024 example": {
    values: 104,
    palette: 6,
    role: 1,
    token: 18,
    unmapped: 45,
    leftovers: { type: 3, "alternative-theme": 31 },
  },
  "Tokens Studio, DTCG form": {
    values: 166,
    palette: 90,
    role: 1,
    token: 15,
    unmapped: 44,
    leftovers: { formula: 7, unit: 2, type: 5, invalid: 2 },
  },
  "Tokens Studio, legacy form": {
    values: 35,
    palette: 9,
    role: 0,
    token: 2,
    unmapped: 15,
    leftovers: { formula: 2, type: 7 },
  },
};

await test("each of the nine import sources accounts for all its values: every value is placed on a palette, a role or a DMS variable, left for the person to map, or listed with its reason, and the proposal applies to a design system that compiles; an importer that drops or invents a value fails it", () => {
  for (const source of IMPORT_SOURCES) {
    const proposal = source.run();
    assert.equal(summarizeImport(proposal).values, source.values, source.id);
    for (const leftover of proposal.leftovers) {
      assert.ok(LEFTOVER_KINDS.includes(leftover.kind), source.id);
      assert.ok(leftover.reason.length > 0, `${source.id} ${leftover.source}`);
    }
    for (const row of proposal.rows) {
      assert.ok(row.confidence >= 0 && row.confidence <= 1, row.id);
      assert.equal(row.target === undefined, row.confidence === 0, row.id);
    }
    assert.doesNotThrow(() => applyImport(proposal), source.id);
  }
});

await test("each source reaches the tiers recorded for it, so a change of the mapping shows as a moved count; an importer that sends Tailwind's palettes to tokens or loses Figma's contexts fails it", () => {
  const tiers = Object.fromEntries(
    IMPORT_SOURCES.map((source) => {
      const { values, palette, role, token, unmapped, leftovers } =
        summarizeImport(source.run());
      const kinds = Object.fromEntries(
        Object.entries(leftovers).filter(([, count]) => count > 0),
      );
      return [
        source.id,
        { values, palette, role, token, unmapped, leftovers: kinds },
      ];
    }),
  );
  assert.deepEqual(tiers, TIERS);
});

await test("the review names what would look wrong: a near-black primary on its dark step, translucent text, a font without files, no primary, no dark; a review that stays silent on shadcn's primary fails it", () => {
  const warnings = Object.fromEntries(
    IMPORT_SOURCES.map((source) => [source.id, reviewImport(source.run())]),
  );
  assert.deepEqual(warnings["shadcn/ui neutral (Tailwind v4)"], [
    {
      kind: "role-near-black",
      role: "primary",
      row: "--primary",
      anchor: "950",
    },
  ]);
  assert.deepEqual(warnings["Tailwind 4.3.5 default theme"], [
    { kind: "no-primary" },
    { kind: "no-dark" },
  ]);
  assert.deepEqual(warnings["Figma native export, 4 modes with IC"], [
    { kind: "no-primary" },
    { kind: "translucent", row: "Text/Muted", path: "ui.text-muted" },
    { kind: "translucent", row: "Text/Faint", path: "ui.text-dimmed" },
  ]);
  assert.deepEqual(warnings["Tokens Studio, DTCG form"], [
    { kind: "font-files", row: "fontFamilies.body" },
  ]);
});

await test("a near-white color taken for a role is flagged as a background, as shadcn's secondary is; a review that lets it pass fails it", () => {
  const shadcn = IMPORT_SOURCES.find((source) =>
    source.id.startsWith("shadcn"),
  );
  assert.ok(shadcn !== undefined);
  const proposal = shadcn.run();
  const warnings = reviewImport({
    ...proposal,
    roles: {
      ...proposal.roles,
      secondary: { kind: "color", row: "--secondary", confidence: 1 },
    },
  });
  assert.ok(
    warnings.some(
      (warning) =>
        warning.kind === "role-near-white" && warning.role === "secondary",
    ),
  );
});

await test("a font placed on a DMS variable is flagged when its stack asks for a named font first, with or without a generic family after it, also through another row; a review that looks only for a generic family the import added passes Satoshi, sans-serif and fails it", () => {
  const flagged = (/** @type {string} */ css) =>
    reviewImport(importTailwind(css)).filter(
      ({ kind }) => kind === "font-files",
    );
  const sans = { kind: "font-files", row: "--font-sans" };
  for (const css of [
    '@theme { --font-sans: "Satoshi", sans-serif; }',
    "@theme { --font-sans: Satoshi; }",
  ])
    assert.deepEqual(flagged(css), [sans]);
  assert.deepEqual(
    flagged(
      "@theme { --font-brand: Satoshi, serif; --font-sans: var(--font-brand); }",
    ),
    [{ kind: "font-files", row: "--font-brand" }, sans],
  );
  assert.deepEqual(
    flagged("@theme { --font-sans: ui-sans-serif, Satoshi; }"),
    [],
  );
});
