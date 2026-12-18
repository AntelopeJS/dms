import assert from "node:assert/strict";
import test from "node:test";
import { GetBlockType } from "../dist/base/block-types.js";
import { KpiCardSchema } from "../dist/base/kpi-card.js";
import { TONES } from "../dist/base/types/tone.js";

await test("a KPI card takes every tone and no other string (fails on a free string, or a tone list that drifted from TONES)", () => {
  for (const tone of TONES) {
    assert.ok(
      KpiCardSchema.safeParse({ title: "Revenue", tone }).success,
      tone,
    );
  }
  assert.equal(
    KpiCardSchema.safeParse({ title: "Revenue", tone: "purple" }).success,
    false,
  );
  assert.ok(KpiCardSchema.safeParse({ title: "Revenue" }).success);
});

await test("the KPI card's tone is an appearance select the inspector offers (fails when it is not grouped or has no enum)", () => {
  const { tone } = GetBlockType("KpiCard").config;
  assert.deepEqual(tone.enum, [...TONES]);
  assert.equal(tone.optional, true);
  assert.equal(tone.ui?.group, "appearance");
  assert.equal(tone.ui?.widget, "select");
});
