import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { ui } from "../dist/base/block-registry/helpers.js";
import {
  RegisterBlockType,
  GetBlockType,
} from "../dist/base/block-registry/registry.js";

/** @param {import("zod").ZodTypeAny} option */
function describeOption(option) {
  const type = `LiteralProbe${Math.random().toString(36).slice(2)}`;
  RegisterBlockType({
    type,
    componentName: "dms-literal-probe",
    meta: { name: type },
    schema: z.object({ option }),
  });
  return GetBlockType(type).config.option;
}

await test("string, number and boolean literals keep their kind and carry their value", () => {
  assert.deepEqual(describeOption(z.literal("a")), {
    type: "string",
    enum: ["a"],
  });
  assert.deepEqual(describeOption(z.literal(3)), {
    type: "number",
    enum: [3],
  });
  assert.deepEqual(describeOption(z.literal(true)), {
    type: "boolean",
    enum: [true],
  });
  assert.deepEqual(describeOption(z.literal(false)), {
    type: "boolean",
    enum: [false],
  });
});

await test("a literal JSON cannot hold is unknown with no enum, never a string enum of that value", () => {
  for (const literal of [
    z.literal(null),
    z.literal(undefined),
    z.literal(10n),
    z.literal(Symbol("s")),
    z.literal(Number.NaN),
    z.literal(Number.POSITIVE_INFINITY),
  ]) {
    assert.deepEqual(describeOption(literal), { type: "unknown" });
  }
});

await test("a union of boolean literals merges into one boolean enum", () => {
  assert.deepEqual(
    describeOption(z.union([z.literal(true), z.literal(false)])),
    { type: "boolean", enum: [true, false] },
  );
});

await test("a union of a string literal and null keeps both branches rather than a string enum holding null", () => {
  const described = describeOption(z.union([z.literal("a"), z.literal(null)]));
  assert.deepEqual(described, {
    type: "union",
    oneOf: [{ type: "string", enum: ["a"] }, { type: "unknown" }],
  });
});

await test("an enum option lists its values in a copy, so freezing the descriptor never reaches zod's own list", () => {
  const schema = z.enum(["draft", "sent"]);
  const described = describeOption(schema);
  assert.deepEqual(described.enum, ["draft", "sent"]);
  assert.notEqual(described.enum, schema.options);
});

await test("a union merged into one enum takes null when a branch does (fails when only the values of the branches are merged)", () => {
  assert.deepEqual(
    describeOption(z.union([z.literal("a").nullable(), z.enum(["b", "c"])])),
    { type: "string", enum: ["a", "b", "c"], nullable: true },
  );
  assert.deepEqual(
    describeOption(z.union([z.literal("a"), z.literal("b").optional()])),
    { type: "string", enum: ["a", "b"], optional: true },
  );
});

await test("an enum is described by the kind of its values (fails when a numeric enum is a string one, which accepts none of them)", () => {
  assert.deepEqual(describeOption(z.enum({ Low: 0, High: 1 })), {
    type: "number",
    enum: [0, 1],
  });
  assert.deepEqual(describeOption(z.enum({ Auto: "auto", None: 0 })), {
    type: "union",
    oneOf: [
      { type: "string", enum: ["auto"] },
      { type: "number", enum: [0] },
    ],
  });
});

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
