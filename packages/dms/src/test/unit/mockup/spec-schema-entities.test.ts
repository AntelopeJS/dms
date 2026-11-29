import Ajv2020 from "ajv/dist/2020";
import { expect } from "chai";
import type { Json, JsonObject } from "../../../mockup";
import { MOCKUP_SPEC_SCHEMA } from "../../helpers/mockup-spec-schema";

const validate = new Ajv2020({ validateFormats: false }).compile(
  MOCKUP_SPEC_SCHEMA,
);

const ORDER = {
  id: 1042,
  customerId: "c1",
  total: 120,
  status: "pending",
  placedAt: "2026-11-13",
};

function specWith(
  fields: JsonObject,
  fixture: Json = { entity: "orders", rows: [ORDER] },
): JsonObject {
  return {
    version: 1,
    entities: {
      customers: { fields: { name: { type: "string" } } },
      orders: { tenantScoped: true, fields },
    },
    pages: [
      {
        id: "orders",
        title: "Orders",
        fixtures: { orders: fixture },
        tree: [],
      },
    ],
  };
}

const FIELDS = {
  id: { type: "number" },
  customerId: { type: "ref", to: "customers" },
  total: { type: "price" },
  status: { type: "enum", values: ["pending", "in_transit", "delivered"] },
  placedAt: { type: "date" },
};

describe("mockup spec JSON Schema entities", () => {
  it("accepts an entities block with every kind of field and a fixture of its rows", () => {
    expect(validate(specWith(FIELDS))).to.equal(true);
  });

  it("refuses a ref without its target, an enum without its values and a field type it does not know (fails when a field is a loose object)", () => {
    const refused: JsonObject[] = [
      { type: "ref" },
      { type: "enum" },
      { type: "enum", values: [] },
      { type: "text" },
      { type: "price", values: ["a"] },
      { type: "ref", to: "customers", values: ["a"] },
    ];
    for (const field of refused) {
      expect(
        validate(specWith({ ...FIELDS, odd: field })),
        JSON.stringify(field),
      ).to.equal(false);
    }
  });

  it("refuses an entity fixture without rows or with a key of its own, and still takes a plain fixture and a $generate one (fails when a malformed entity fixture reads as plain data)", () => {
    expect(validate(specWith(FIELDS, { entity: "orders" }))).to.equal(false);
    expect(
      validate(specWith(FIELDS, { entity: "orders", rows: [], extra: 1 })),
    ).to.equal(false);
    expect(
      validate(specWith(FIELDS, { entity: "orders", rows: [1] })),
    ).to.equal(false);
    expect(validate(specWith(FIELDS, [ORDER]))).to.equal(true);
    expect(validate(specWith(FIELDS, { value: 9 }))).to.equal(true);
    expect(
      validate(specWith(FIELDS, { $generate: { fields: { id: "id" } } })),
    ).to.equal(true);
  });
});
