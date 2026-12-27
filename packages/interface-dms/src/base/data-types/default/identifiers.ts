/** Stable legal and bank identifier data types. @packageDocumentation */
import { z } from "zod";
import { FormComponents } from "../../form-schema";
import { DataType, RegisterDataType } from "../core";
import type { ValueProxyOrValue } from "@antelopejs/interface-database";
import { DefaultDataCompareTypes } from "../compare-types";
import {
  BicTypeOptions,
  CompanyNumberTypeOptions,
  IbanTypeOptions,
  VatNumberTypeOptions,
} from "./options";
import {
  identifierFilterText,
  isCompanyNumberCountry,
  readBic,
  readCompanyNumber,
  readIban,
  readVatNumber,
} from "../internal/legal-identifiers";

const IDENTIFIER_COMPARE_TYPES = [
  DefaultDataCompareTypes.Is,
  DefaultDataCompareTypes.IsNot,
  DefaultDataCompareTypes.Contains,
  DefaultDataCompareTypes.NotContains,
  DefaultDataCompareTypes.IsEmpty,
  DefaultDataCompareTypes.IsNotEmpty,
];

type FilterArguments = Parameters<DataType["filter"]>;

/**
 * Filters an identifier column on the text `read` makes of the typed value,
 * so `is` and `contains` find the stored compact identifier. `is` and
 * `is_not` compare that text as text: a company number's digits are not a
 * number.
 */
function filterIdentifier(
  type: DataType,
  read: (value: string) => string | undefined,
  [context, proxy, key, value, mode, row]: FilterArguments,
): ValueProxyOrValue<boolean> {
  const text = identifierFilterText(String(value), read);
  if (mode === "is") return proxy.eq(text);
  if (mode === "is_not") return proxy.ne(text);
  return DataType.prototype.filter.call(
    type,
    context,
    proxy,
    key,
    text,
    mode,
    row,
  );
}

/**
 * A string schema that stores what `read` returns and refuses, with
 * `message`, a value it cannot read.
 */
function identifierSchema(
  read: (value: string) => string | undefined,
  message: string,
) {
  return z.string().transform((value, context) => {
    const canonical = read(value);
    if (canonical !== undefined) return canonical;
    context.addIssue({ code: z.ZodIssueCode.custom, message });
    return z.NEVER;
  });
}

/**
 * The `iban` data type: an IBAN, checked against its check digits (ISO
 * 13616, modulo 97) and stored without spaces in upper case
 * (`BE68539007547034`). Spaces, dots, dashes and slashes typed in it are
 * dropped. The length each country gives its IBAN is not checked. A refused
 * value carries `$dms.field_errors.invalid_iban`.
 *
 * It filters with `contains` (the default), `is`, `is_not`, `not_contains`,
 * `is_empty` and `is_not_empty`. The value of a filter is read as a typed one:
 * `BE68 5390` finds `BE68539007547034`.
 *
 * @docsApi
 */
@RegisterDataType("iban")
export class IbanType extends DataType {
  constructor(public readonly options: IbanTypeOptions = {}) {
    super(IDENTIFIER_COMPARE_TYPES, DefaultDataCompareTypes.Contains, options);
  }

  protected defaultInputComponent() {
    return FormComponents.InputIdentifier({
      identifier: "iban",
      placeholder: this.options.placeholder,
    });
  }

  override filter(...args: FilterArguments): ValueProxyOrValue<boolean> {
    return filterIdentifier(this, readIban, args);
  }

  getValidation() {
    return identifierSchema(readIban, "$dms.field_errors.invalid_iban");
  }
}

/**
 * The `bic` data type: a BIC of 8 or 11 characters (ISO 9362), stored
 * without spaces in upper case. It holds four characters for the party, two
 * letters for the country, two characters for the location and an optional
 * branch of three. Spaces, dots, dashes and slashes typed in it are dropped. A
 * refused value carries `$dms.field_errors.invalid_bic`.
 *
 * It filters as {@link IbanType} does.
 *
 * @docsApi
 */
@RegisterDataType("bic")
export class BicType extends DataType {
  constructor(public readonly options: BicTypeOptions = {}) {
    super(IDENTIFIER_COMPARE_TYPES, DefaultDataCompareTypes.Contains, options);
  }

  protected defaultInputComponent() {
    return FormComponents.InputIdentifier({
      identifier: "bic",
      placeholder: this.options.placeholder,
    });
  }

  override filter(...args: FilterArguments): ValueProxyOrValue<boolean> {
    return filterIdentifier(this, readBic, args);
  }

  getValidation() {
    return identifierSchema(readBic, "$dms.field_errors.invalid_bic");
  }
}

/**
 * The `vat_number` data type: a VAT number of the EU, Northern Ireland or
 * Great Britain, stored as VIES writes it (`BE0123456749`). Spaces, dots, dashes
 * and slashes typed in it are dropped. A refused value carries
 * `$dms.field_errors.invalid_vat_number`.
 *
 * The number must have the format of its country. Greece is `EL`, and a typed
 * `GR` is read as `EL`; Northern Ireland is `XI`. The check digits are checked
 * for Belgium, Germany, France (a key of digits only), Italy and Luxembourg. The
 * DMS does not ask VIES whether the number is registered.
 *
 * It filters as {@link IbanType} does.
 *
 * @docsApi
 */
@RegisterDataType("vat_number")
export class VatNumberType extends DataType {
  constructor(public readonly options: VatNumberTypeOptions = {}) {
    super(IDENTIFIER_COMPARE_TYPES, DefaultDataCompareTypes.Contains, options);
  }

  protected defaultInputComponent() {
    return FormComponents.InputIdentifier({
      identifier: "vat_number",
      placeholder: this.options.placeholder,
      defaultCountry: this.options.defaultCountry,
    });
  }

  override filter(...args: FilterArguments): ValueProxyOrValue<boolean> {
    return filterIdentifier(
      this,
      (value) => readVatNumber(value, this.options.defaultCountry),
      args,
    );
  }

  getValidation() {
    const { defaultCountry } = this.options;
    return identifierSchema(
      (value) => readVatNumber(value, defaultCountry),
      "$dms.field_errors.invalid_vat_number",
    );
  }
}

/**
 * The `company_number` data type: the registration number of a company in
 * its country's register, stored as digits only. Spaces, dots, dashes and
 * slashes typed in it are dropped, and so is the code of its `country` typed in
 * front (`BE 0123.456.749`). A refused value carries
 * `$dms.field_errors.invalid_company_number`.
 *
 * A Belgian number is checked modulo 97, and one of nine digits, written before
 * 2005, gets its leading zero. A French SIREN is checked with the Luhn
 * algorithm.
 *
 * It filters as {@link IbanType} does, and compares the digits as text.
 *
 * @docsApi
 */
@RegisterDataType("company_number")
export class CompanyNumberType extends DataType {
  /** @throws When `options.country` is not a country it reads. */
  constructor(public readonly options: CompanyNumberTypeOptions) {
    if (!isCompanyNumberCountry(options?.country)) {
      throw new Error(
        `CompanyNumberType reads a company number of "BE" or "FR", not ${JSON.stringify(options?.country)}`,
      );
    }
    super(IDENTIFIER_COMPARE_TYPES, DefaultDataCompareTypes.Contains, options);
  }

  protected defaultInputComponent() {
    return FormComponents.InputIdentifier({
      identifier: "company_number",
      placeholder: this.options.placeholder,
      country: this.options.country,
    });
  }

  override filter(...args: FilterArguments): ValueProxyOrValue<boolean> {
    return filterIdentifier(
      this,
      (value) => readCompanyNumber(value, this.options.country),
      args,
    );
  }

  getValidation() {
    const { country } = this.options;
    return identifierSchema(
      (value) => readCompanyNumber(value, country),
      "$dms.field_errors.invalid_company_number",
    );
  }
}
