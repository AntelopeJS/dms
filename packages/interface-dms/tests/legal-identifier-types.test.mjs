import assert from "node:assert/strict";
import test from "node:test";
import {
  CreateDataType,
  dataTypeFilter,
  serializeType,
} from "../dist/base/data-types/core.js";
import { DefaultDataTypes } from "../dist/base/data-types/default-types.js";

/**
 * What the type's schema makes of `value`: the stored form, or the message it refuses it with.
 *
 * @param {{ getValidation(): import("zod").ZodType<string, string> }} type
 * @param {string} value
 * @returns {Promise<string>}
 */
async function save(type, value) {
  const result = await type.getValidation().safeParseAsync(value);
  return result.success ? result.data : result.error.issues[0].message;
}

await test("an IBAN typed with spaces in lower case is stored compact in upper case (fails on a schema that keeps the text as typed)", async () => {
  const type = new DefaultDataTypes.IbanType();
  assert.equal(await save(type, "be68 5390 0754 7034"), "BE68539007547034");
  assert.equal(
    await save(type, "FR14 2004 1010 0505 0001 3M02 606"),
    "FR1420041010050500013M02606",
  );
  assert.equal(
    await save(type, "DE89 3704 0044 0532 0130 00"),
    "DE89370400440532013000",
  );
});

await test("an IBAN whose check digits do not match, or cut short, is refused with its sentence (fails on a shape-only check)", async () => {
  const type = new DefaultDataTypes.IbanType();
  for (const typed of [
    "BE68 5390 0754 7035",
    "BE86 5390 0754 7034",
    "BE68 5390 0754",
    "",
  ]) {
    assert.equal(
      await save(type, typed),
      "$dms.field_errors.invalid_iban",
      typed,
    );
  }
});

await test("a BIC of 8 or 11 characters is stored compact, any other length or a digit in its country is refused", async () => {
  const type = new DefaultDataTypes.BicType();
  assert.equal(await save(type, "exam be bb"), "EXAMBEBB");
  assert.equal(await save(type, "EXAM BE BB 123"), "EXAMBEBB123");
  for (const typed of ["EXAMBEB", "EXAMBEBB12", "EXAM1EBB"]) {
    assert.equal(
      await save(type, typed),
      "$dms.field_errors.invalid_bic",
      typed,
    );
  }
});

await test("a VAT number is stored as VIES writes it, its check digits checked where the country's rule is public (fails on a shape-only check)", async () => {
  const type = new DefaultDataTypes.VatNumberType();
  const valid = {
    "be 0123.456.749": "BE0123456749",
    "BE 123 456 749": "BE0123456749",
    "DE 123 456 788": "DE123456788",
    "FR 11 123 456 782": "FR11123456782",
    "IT 1234 5678 903": "IT12345678903",
    "LU 1234 5613": "LU12345613",
    "GR 123456789": "EL123456789",
    "NL 123456789 B01": "NL123456789B01",
  };
  for (const [typed, stored] of Object.entries(valid)) {
    assert.equal(await save(type, typed), stored, typed);
  }
  for (const typed of [
    "BE0123456789",
    "DE123456789",
    "FR12123456782",
    "IT12345678901",
    "LU12345614",
    "NL123456789",
    "QQ123456789",
    "0123456749",
  ]) {
    assert.equal(
      await save(type, typed),
      "$dms.field_errors.invalid_vat_number",
      typed,
    );
  }
});

await test("a VAT number typed without its country's code reads in defaultCountry (fails when the prefix is required, or when its first two letters are taken for a country that is none)", async () => {
  const type = new DefaultDataTypes.VatNumberType({ defaultCountry: "BE" });
  assert.equal(await save(type, "0123.456.749"), "BE0123456749");
  assert.equal(await save(type, "FR11123456782"), "FR11123456782");
  assert.equal(type.inputComponent().options.defaultCountry, "BE");
  const british = new DefaultDataTypes.VatNumberType({ defaultCountry: "GB" });
  assert.equal(await save(british, "GD001"), "GBGD001");
  assert.equal(await save(british, "GB HA500"), "GBHA500");
  const french = new DefaultDataTypes.VatNumberType({ defaultCountry: "FR" });
  assert.equal(await save(french, "AB 123 456 789"), "FRAB123456789");
  assert.equal(await save(french, "BE0123456749"), "BE0123456749");
});

await test("a company number is stored as the digits of its country's register, its check digits checked", async () => {
  const belgian = new DefaultDataTypes.CompanyNumberType({ country: "BE" });
  assert.equal(await save(belgian, "0123.456.749"), "0123456749");
  assert.equal(await save(belgian, "BE 123 456 749"), "0123456749");
  for (const typed of ["0123.456.789", "2123.456.749"]) {
    assert.equal(
      await save(belgian, typed),
      "$dms.field_errors.invalid_company_number",
      typed,
    );
  }
  const french = new DefaultDataTypes.CompanyNumberType({ country: "FR" });
  assert.equal(await save(french, "123 456 782"), "123456782");
  assert.equal(
    await save(french, "123 456 789"),
    "$dms.field_errors.invalid_company_number",
  );
});

await test("a company number type without a country it reads throws when it is built (fails when every value is refused at save instead)", () => {
  assert.throws(() => CreateDataType("company_number"), /CompanyNumberType/);
  assert.throws(
    () => new DefaultDataTypes.CompanyNumberType({ country: "XX" }),
    /"XX"/,
  );
});

await test("each identifier type registers under its id and draws the identifier input", () => {
  const types = {
    iban: new DefaultDataTypes.IbanType(),
    bic: new DefaultDataTypes.BicType(),
    vat_number: new DefaultDataTypes.VatNumberType(),
    company_number: new DefaultDataTypes.CompanyNumberType({ country: "BE" }),
  };
  for (const [id, type] of Object.entries(types)) {
    const serialized = serializeType(type);
    assert.equal(serialized?.id, id);
    assert.equal(
      serialized?.inputComponent.componentName,
      "dms-input-identifier",
    );
    assert.equal(serialized?.inputComponent.options.identifier, id);
  }
  assert.equal(types.company_number.inputComponent().options.country, "BE");
});

/**
 * What a filter of `type` asks the database for, read off a proxy that
 * records the comparison instead of running it.
 *
 * @param {import("../dist/component-options/data-type.js").DataType} type
 * @param {string} mode
 * @param {string} value
 */
function filterQuery(type, mode, value) {
  const proxy = {
    /** @param {unknown} compared */
    eq: (compared) => ({ eq: compared }),
    /** @param {unknown} compared */
    ne: (compared) => ({ ne: compared }),
    /** @param {string} pattern */
    match: (pattern) => ({ match: pattern }),
  };
  return type.filter({}, proxy, "field", value, mode, {});
}

await test("a filter typed as printed looks for the stored compact identifier (fails when the typed text reaches the database as typed)", () => {
  const iban = new DefaultDataTypes.IbanType();
  assert.deepEqual(filterQuery(iban, "contains", "be68 5390"), {
    match: "(?i)BE685390",
  });
  assert.deepEqual(filterQuery(iban, "is", "be68 5390 0754 7034"), {
    eq: "BE68539007547034",
  });
  const vat = new DefaultDataTypes.VatNumberType({ defaultCountry: "BE" });
  assert.deepEqual(filterQuery(vat, "is_not", "0123.456.749"), {
    ne: "BE0123456749",
  });
});

await test("a filter of only separators looks for the typed text (fails when it compacts to an empty text, which every row contains)", () => {
  const iban = new DefaultDataTypes.IbanType();
  assert.deepEqual(filterQuery(iban, "contains", "--"), { match: "(?i)--" });
  assert.deepEqual(filterQuery(iban, "is", " / "), { eq: " / " });
  const vat = new DefaultDataTypes.VatNumberType({ defaultCountry: "BE" });
  assert.deepEqual(filterQuery(vat, "contains", "."), { match: "(?i)\\." });
});

await test("a company number filter compares text, not the number its digits spell (fails when 0123456749 is read as 123456749)", () => {
  const belgian = new DefaultDataTypes.CompanyNumberType({ country: "BE" });
  assert.deepEqual(filterQuery(belgian, "is", "0123456749"), {
    eq: "0123456749",
  });
  assert.deepEqual(filterQuery(belgian, "is", "0123.456.749"), {
    eq: "0123456749",
  });
  assert.deepEqual(filterQuery(belgian, "contains", "0123.456"), {
    match: "(?i)0123456",
  });
});

await test("dataTypeFilter compares a field as its data type does (fails when the type's filter is handed over unbound, or its value and mode are swapped)", () => {
  const vat = new DefaultDataTypes.VatNumberType({ defaultCountry: "BE" });
  const proxy = {
    /** @param {unknown} compared */
    eq: (compared) => ({ eq: compared }),
  };
  assert.deepEqual(
    dataTypeFilter(vat)({}, proxy, "vat", "0123.456.749", "is", {}),
    { eq: "BE0123456749" },
  );
});
