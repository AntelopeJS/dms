import assert from "node:assert/strict";
import { test } from "node:test";
import { GetMetadata } from "@antelopejs/interface-core";
import { TableViewMeta } from "@antelopejs/interface-dms/base/table-view";
import { inlineProductDataAPI } from "./data-api";
import { seedProducts } from "./database";

/** Resolves when the case has run. */
export const settled =
  test("the price column accepts every price of the seeded catalogue, 59.9 included; a column that counts in cents refuses it and draws 649 as 6.49", () => {
    const { type } = GetMetadata(inlineProductDataAPI, TableViewMeta).columns
      .price;
    const refused = seedProducts().filter(
      ({ price }) => !type.getValidation().safeParse(price).success,
    );
    assert.deepEqual(refused, []);
  });
