import { describe, expect, it } from "vitest";
import type { isObject } from "../layers/dms-core/app/utils/type-check";
import { parseMockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import { mockupState } from "./helpers/mockup-runtime";
import { CUSTOMERS, ORDERS } from "./helpers/mockup-entities";

/** What a stream event may carry: anything, once parsed. */
type Received = Parameters<typeof isObject>[0];

/** `ORDERS` as the browser receives it, with `changes` written over it. */
function ordersWith(changes: Record<string, Received>) {
  return { ...ORDERS, ...changes };
}

function parsedWith(entity: Received) {
  return parseMockupState({ ...mockupState(), entities: [entity] });
}

describe("the entities of a mockup state", () => {
  it("keeps the entities and the connection the contract sends, in order, rows and pages included (fails when the guard drops a key or reorders them)", () => {
    const parsed = parseMockupState(
      mockupState({ entities: [CUSTOMERS, ORDERS], connection: "crm" }),
    );

    expect(parsed?.entities).toEqual([CUSTOMERS, ORDERS]);
    expect(parsed?.connection).toBe("crm");
  });

  it("keeps a state with neither, as the spec of a mockup without data sends it (fails when the guard requires entities)", () => {
    const parsed = parseMockupState(mockupState());

    expect(parsed).toBeDefined();
    expect(parsed?.entities).toBeUndefined();
    expect(parsed?.connection).toBeUndefined();
  });

  it.each([
    [
      "a field type the spec does not know",
      { fields: [{ name: "id", type: "uuid" }] },
    ],
    ["a field without a name", { fields: [{ type: "string" }] }],
    [
      "a ref without its target",
      { fields: [{ name: "customerId", type: "ref" }] },
    ],
    [
      "a ref whose target is not a name",
      { fields: [{ name: "customerId", type: "ref", to: 3 }] },
    ],
    [
      "a target on a field that is not a ref",
      { fields: [{ name: "name", type: "string", to: "customers" }] },
    ],
    ["an enum without values", { fields: [{ name: "status", type: "enum" }] }],
    [
      "an enum with an empty list of values",
      { fields: [{ name: "status", type: "enum", values: [] }] },
    ],
    [
      "an enum with a value that is not a string",
      { fields: [{ name: "status", type: "enum", values: ["pending", 2] }] },
    ],
    [
      "values on a field that is not an enum",
      { fields: [{ name: "name", type: "string", values: ["a"] }] },
    ],
    ["a field that is not an object", { fields: ["id"] }],
    ["fields that are not a list", { fields: { id: { type: "string" } } }],
    ["a row that is a list", { rows: [[1042]] }],
    ["a row that is null", { rows: [null] }],
    ["a row holding a function", { rows: [{ id: 1, kept: () => 1 }] }],
    ["rows that are not a list", { rows: { 1042: { id: 1042 } } }],
    ["a tenantScoped that is not true", { tenantScoped: false }],
    ["a page id that is not a string", { pages: ["orders", 7] }],
    ["an entity without a name", { name: undefined }],
  ])(
    "refuses an entity with %s (fails when the guard skips that part of the entity)",
    (_part, changes) => {
      expect(parsedWith(ordersWith(changes))).toBeUndefined();
    },
  );

  it("refuses entities written as the spec keys them, and an entity that is not an object (fails when the guard reads only the list)", () => {
    expect(
      parseMockupState({ ...mockupState(), entities: { orders: ORDERS } }),
    ).toBeUndefined();
    expect(parsedWith("orders")).toBeUndefined();
    expect(parsedWith(null)).toBeUndefined();
  });

  it("refuses a malformed entity among good ones (fails when the guard reads the first entity alone)", () => {
    expect(
      parseMockupState({
        ...mockupState(),
        entities: [CUSTOMERS, ordersWith({ pages: "orders" })],
      }),
    ).toBeUndefined();
  });

  it("refuses a connection that is not a string (fails when the guard skips it)", () => {
    expect(
      parseMockupState({ ...mockupState(), connection: 3 }),
    ).toBeUndefined();
  });
});
