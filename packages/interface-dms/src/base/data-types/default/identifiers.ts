/** Stable legal and bank identifier data types. @packageDocumentation */
import { z } from "zod";
import { FormComponents } from "../../form-schema";
import { DataType, RegisterDataType } from "../core";
import { DefaultDataCompareTypes } from "../compare-types";
import {
  BicTypeOptions,
  CompanyNumberTypeOptions,
  IbanTypeOptions,
  VatNumberTypeOptions,
} from "./options";
import {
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
 * (`BE68539007547034`).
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

  getValidation() {
    return identifierSchema(readIban, "$dms.field_errors.invalid_iban");
  }
}

/**
 * The `bic` data type: a BIC of 8 or 11 characters (ISO 9362), stored
 * without spaces in upper case.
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

  getValidation() {
    return identifierSchema(readBic, "$dms.field_errors.invalid_bic");
  }
}

/**
 * The `vat_number` data type: a VAT number of the EU, Northern Ireland or
 * Great Britain, stored as VIES writes it (`BE0123456749`).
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
 * its country's register, stored as digits only.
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

  getValidation() {
    const { country } = this.options;
    return identifierSchema(
      (value) => readCompanyNumber(value, country),
      "$dms.field_errors.invalid_company_number",
    );
  }
}
