/**
 * An address cell writes the postal code and the city as one part, the way
 * an address is written on an envelope ("75001 Paris").
 *
 * @packageDocumentation
 */
import { beforeAll, expect, it } from "vitest";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import { registerDefaults } from "./helpers/default-data-types";
import { defined } from "./helpers/defined";

let formatAddress: NonNullable<DataType["formatter"]>["default"];

beforeAll(() => {
  const dataTypes = registerDefaults({
    useDmsApp: () => ({
      $i18n: {
        t: (key: string) => (key === "country.FR" ? "France" : key),
        locale: { value: "fr" },
      },
    }),
  });
  formatAddress = defined(dataTypes.get("address")?.formatter?.default);
});

it("joins the postal code and the city with a space, not a comma", () => {
  const address = {
    streetName: "Rue de Rivoli",
    houseNumber: "12",
    postalCode: "75001",
    city: "Paris",
    countryCode: "FR",
  };
  expect(formatAddress(address, "fr", {}, {})).toBe(
    "Rue de Rivoli 12, 75001 Paris, France",
  );
});

it("keeps the city alone when the address has no postal code", () => {
  expect(formatAddress({ city: "Paris" }, "fr", {}, {})).toBe("Paris");
});
