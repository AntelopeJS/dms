import { expect } from "chai";
import { z } from "zod";
import { type Json, jsonObjectSchema, jsonSchema } from "../../../mockup";
import { allowedKeysError } from "../../../validation";

/** The decoder {@link jsonSchema} answers as, without its fast path. */
const unionJson: z.ZodType<Json> = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(z.lazy(() => unionJson)),
  z.record(
    z.string(),
    z.lazy(() => unionJson),
  ),
]);
const unionObject = z.record(z.string(), unionJson);

class Point {
  x = 1;
}

/** An object that holds itself. */
interface Cycle {
  n: number;
  self?: Cycle;
}

/** A number inside as many arrays as it takes. */
type Nested = number | Nested[];

/** Values a plain copy reads otherwise than the union: each must answer as the union does. */
function edgeValues(): unknown[] {
  const cycle: Cycle = { n: 1 };
  cycle.self = cycle;
  const shared = { s: 1 };
  const sparse: unknown[] = [];
  sparse[0] = 1;
  sparse[2] = 3;
  let deep: Nested = 1;
  for (let level = 0; level < 300; level += 1) deep = [deep];
  return [
    { a: [1, { b: Infinity }] },
    { a: Number.NaN },
    { a: undefined },
    sparse,
    { a: new Date(0) },
    { a: new Point() },
    JSON.parse('{"__proto__": {"x": 1}, "a": 2}'),
    { a: 1, [Symbol("s")]: 2 },
    Object.assign(Object.create(null), { a: [1] }),
    cycle,
    { x: shared, y: shared },
    deep,
    "not an object",
    { pages: [{ id: "home", rows: [{ id: 1, name: "Ada" }] }] },
  ];
}

describe("[unit] the JSON decoders", () => {
  it("answer every value as the zod union does, issues included (fails when the fast path accepts Infinity, keeps a __proto__ key or a class instance, or walks a cycle forever)", () => {
    const pairs = [
      [jsonSchema, unionJson],
      [jsonObjectSchema, unionObject],
      [
        z.strictObject({ fixtures: jsonObjectSchema }),
        z.strictObject({ fixtures: unionObject }),
      ],
    ] as const;
    for (const [decoder, union] of pairs) {
      for (const value of edgeValues()) {
        for (const input of [value, { fixtures: value }]) {
          const params = { error: allowedKeysError };
          expect(decoder.safeParse(input, params)).to.deep.equal(
            union.safeParse(input, params),
          );
        }
      }
    }
  });

  it("copy a JSON value: the answer shares no object with it (fails when the fast path hands back the value itself)", () => {
    const value = { rows: [{ id: 1 }] };
    const decoded = jsonObjectSchema.parse(value);
    expect(decoded).to.deep.equal(value);
    expect(decoded).to.not.equal(value);
    expect(decoded.rows).to.not.equal(value.rows);
  });
});
