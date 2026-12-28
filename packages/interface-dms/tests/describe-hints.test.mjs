import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { ui } from "../dist/base/block-registry/helpers.js";
import {
  RegisterBlockType,
  GetBlockType,
} from "../dist/base/block-registry/registry.js";

/** @param {import("zod").ZodType} option */
function describeOption(option) {
  const type = `HintProbe${Math.random().toString(36).slice(2)}`;
  RegisterBlockType({
    type,
    componentName: "dms-hint-probe",
    meta: { name: type },
    schema: z.object({ option }),
  });
  return GetBlockType(type).config.option;
}

await test("hints and a description set before a refine survive it, though zod 4 clones the schema rather than wrapping it", () => {
  const option = ui(z.string().describe("Where it goes."), {
    label: "Link",
    widget: "url",
  })
    .refine((value) => value.startsWith("/"))
    .optional();
  assert.deepEqual(describeOption(option), {
    type: "string",
    optional: true,
    description: "Where it goes.",
    ui: { label: "Link", widget: "url" },
  });
});

await test("a transformed option is described by the input it accepts, and a preprocessed one by the schema it feeds", () => {
  assert.deepEqual(
    describeOption(z.string().transform((value) => value.length)),
    { type: "string" },
  );
  assert.deepEqual(
    describeOption(z.preprocess((value) => Number(value), z.number())),
    {
      type: "number",
    },
  );
});

await test("an option a schema makes required again is described as required (fails when the optional it wraps wins)", () => {
  const { option } = z
    .object({ option: z.string().optional() })
    .required({ option: true }).shape;
  assert.deepEqual(describeOption(option), { type: "string" });
  assert.deepEqual(describeOption(option.optional()), {
    type: "string",
    optional: true,
  });
});

await test("an option with a prefault or a catch is optional, as it may be left out (fails when only .optional() counts)", () => {
  assert.deepEqual(describeOption(z.string().prefault("a")), {
    type: "string",
    optional: true,
  });
  assert.deepEqual(describeOption(z.string().catch("a")), {
    type: "string",
    optional: true,
  });
});

await test("the default given last is the one described, as it is the one zod applies (fails when the inner default wins)", () => {
  const option = z.string().default("inner").default("outer");
  assert.equal(option.parse(undefined), "outer");
  assert.deepEqual(describeOption(option), {
    type: "string",
    default: "outer",
  });
  assert.deepEqual(
    describeOption(z.string().default("inner").nullable().default(null)),
    { type: "string", nullable: true, default: null },
  );
});
