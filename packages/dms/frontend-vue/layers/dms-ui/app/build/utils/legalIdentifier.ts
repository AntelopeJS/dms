/** Keep in sync with `CompanyNumberCountry` from `@antelopejs/interface-dms`. */
export type CompanyNumberCountry = "BE" | "FR";

/**
 * What a person types, without its spaces, dots, dashes and
 * slashes, in upper case.
 */
export function compactIdentifier(value: string): string {
  return value.replace(/[\s.\-/]/g, "").toUpperCase();
}

/** The remainder of a digit string of any length divided by 97. */
function mod97(digits: string): number {
  let remainder = 0;
  for (const digit of digits) {
    remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder;
}

/** Whether a digit string passes the Luhn check (ISO/IEC 7812). */
function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let index = 0; index < digits.length; index++) {
    const digit = Number(digits[digits.length - 1 - index]);
    const weighted = index % 2 === 1 ? digit * 2 : digit;
    sum += weighted > 9 ? weighted - 9 : weighted;
  }
  return sum % 10 === 0;
}

const IBAN = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

/**
 * An IBAN without spaces (`BE68539007547034`), checked against its
 * two check digits (ISO 13616, modulo 97); `undefined` when it is none.
 */
export function readIban(value: string): string | undefined {
  const iban = compactIdentifier(value);
  if (!IBAN.test(iban)) return undefined;
  const numeric = `${iban.slice(4)}${iban.slice(0, 4)}`.replace(
    /[A-Z]/g,
    (letter) => String(letter.charCodeAt(0) - 55),
  );
  return mod97(numeric) === 1 ? iban : undefined;
}

/** An IBAN as printed, in groups of four: `BE68 5390 0754 7034`. */
export function formatIban(iban: string): string {
  return iban.replace(/(.{4})(?=.)/g, "$1 ");
}

const BIC = /^[A-Z0-9]{4}[A-Z]{2}[A-Z0-9]{2}(?:[A-Z0-9]{3})?$/;

/**
 * A BIC of 8 or 11 characters (ISO 9362): party prefix, country,
 * location and an optional branch; `undefined` when it is none.
 */
export function readBic(value: string): string | undefined {
  const bic = compactIdentifier(value);
  return BIC.test(bic) ? bic : undefined;
}

/** The ten digits of a Belgian enterprise number, or `undefined`. */
function readBelgianEnterpriseNumber(digits: string): string | undefined {
  const number = digits.length === 9 ? `0${digits}` : digits;
  if (!/^[01]\d{9}$/.test(number)) return undefined;
  const check = 97 - mod97(number.slice(0, 8));
  return check === Number(number.slice(8)) ? number : undefined;
}

/** The nine digits of a French SIREN, or `undefined`. */
function readSiren(digits: string): string | undefined {
  return /^\d{9}$/.test(digits) && passesLuhn(digits) ? digits : undefined;
}

const COMPANY_NUMBER_READERS = new Map<
  string,
  (digits: string) => string | undefined
>([
  ["BE", readBelgianEnterpriseNumber],
  ["FR", readSiren],
]);

/** Whether `country` is one whose company number is read. */
export function isCompanyNumberCountry(
  country: unknown,
): country is CompanyNumberCountry {
  return typeof country === "string" && COMPANY_NUMBER_READERS.has(country);
}

/**
 * A company registration number of `country` as its register
 * writes it, digits only: a Belgian enterprise number of ten digits (the
 * nine of before 2005 get their leading zero), a French SIREN of nine.
 * Typed with its country's code in front (`BE 0123.456.749`), it reads the
 * same. `undefined` when it is none.
 */
export function readCompanyNumber(
  value: string,
  country: CompanyNumberCountry,
): string | undefined {
  const compact = compactIdentifier(value);
  const digits = compact.startsWith(country)
    ? compact.slice(country.length)
    : compact;
  return COMPANY_NUMBER_READERS.get(country)?.(digits);
}

/**
 * A company registration number as its country prints it:
 * `0123.456.749` in Belgium, `123 456 782` in France.
 */
export function formatCompanyNumber(
  number: string,
  country: CompanyNumberCountry,
): string {
  if (country === "BE") {
    return `${number.slice(0, 4)}.${number.slice(4, 7)}.${number.slice(7)}`;
  }
  return number.replace(/(\d{3})(?=\d)/g, "$1 ");
}

/**
 * The format of each country's VAT number after its country code, as the
 * EU's VIES service lists it, plus Northern Ireland (`XI`) and Great Britain.
 */
const VAT_NUMBER_FORMATS = new Map<string, RegExp>([
  ["AT", /^U\d{8}$/],
  ["BE", /^[01]\d{9}$/],
  ["BG", /^\d{9,10}$/],
  ["CY", /^\d{8}[A-Z]$/],
  ["CZ", /^\d{8,10}$/],
  ["DE", /^\d{9}$/],
  ["DK", /^\d{8}$/],
  ["EE", /^\d{9}$/],
  ["EL", /^\d{9}$/],
  ["ES", /^[A-Z0-9]\d{7}[A-Z0-9]$/],
  ["FI", /^\d{8}$/],
  ["FR", /^[A-HJ-NP-Z0-9]{2}\d{9}$/],
  ["GB", /^(?:\d{9}|\d{12}|GD\d{3}|HA\d{3})$/],
  ["HR", /^\d{11}$/],
  ["HU", /^\d{8}$/],
  ["IE", /^(?:\d{7}[A-W][A-IW]?|\d[A-Z+*]\d{5}[A-W])$/],
  ["IT", /^\d{11}$/],
  ["LT", /^(?:\d{9}|\d{12})$/],
  ["LU", /^\d{8}$/],
  ["LV", /^\d{11}$/],
  ["MT", /^\d{8}$/],
  ["NL", /^\d{9}B\d{2}$/],
  ["PL", /^\d{10}$/],
  ["PT", /^\d{9}$/],
  ["RO", /^[1-9]\d{1,9}$/],
  ["SE", /^\d{10}01$/],
  ["SI", /^\d{8}$/],
  ["SK", /^\d{10}$/],
  ["XI", /^(?:\d{9}|\d{12}|GD\d{3}|HA\d{3})$/],
]);

/** German VAT check digit: ISO 7064 MOD 11,10 over the first eight digits. */
function passesGermanCheck(number: string): boolean {
  let product = 10;
  for (const digit of number.slice(0, 8)) {
    let sum = (Number(digit) + product) % 10;
    if (sum === 0) sum = 10;
    product = (2 * sum) % 11;
  }
  const check = (11 - product) % 10;
  return check === Number(number[8]);
}

/** French VAT key: `(12 + 3 × (SIREN mod 97)) mod 97`, when it is numeric. */
function passesFrenchCheck(number: string): boolean {
  const key = number.slice(0, 2);
  if (!/^\d{2}$/.test(key)) return true;
  const siren = number.slice(2);
  return Number(key) === (12 + 3 * mod97(siren)) % 97;
}

/** Luxembourg VAT: the first six digits modulo 89 are the last two. */
function passesLuxembourgCheck(number: string): boolean {
  return Number(number.slice(0, 6)) % 89 === Number(number.slice(6));
}

/** The check digits of the countries whose public rule is stable; the format only elsewhere. */
const VAT_CHECKS = new Map<string, (number: string) => boolean>([
  ["BE", (number) => readBelgianEnterpriseNumber(number) !== undefined],
  ["DE", passesGermanCheck],
  ["FR", passesFrenchCheck],
  ["IT", passesLuhn],
  ["LU", passesLuxembourgCheck],
]);

/** The code a person may type for a VAT country, read as VIES writes it. */
const VAT_PREFIX_ALIASES = new Map([["GR", "EL"]]);

/**
 * A VAT number as VIES writes it (`BE0123456749`): its country's
 * code, then its number without spaces. The number must have its country's
 * format; Belgium, Germany, France, Italy and Luxembourg also check its check
 * digits. A number typed without its country's code reads in
 * `defaultCountry`, and a Belgian one of nine digits gets its leading zero.
 * `undefined` when it is none.
 */
export function readVatNumber(
  value: string,
  defaultCountry?: string,
): string | undefined {
  const compact = compactIdentifier(value);
  const typedPrefix = compact.slice(0, 2);
  const isPrefixed = /^[A-Z]{2}$/.test(typedPrefix);
  const prefix = isPrefixed ? typedPrefix : defaultCountry?.toUpperCase();
  if (!prefix) return undefined;
  const country = VAT_PREFIX_ALIASES.get(prefix) ?? prefix;
  const format = VAT_NUMBER_FORMATS.get(country);
  if (!format) return undefined;
  const typed = isPrefixed ? compact.slice(2) : compact;
  const number = country === "BE" && typed.length === 9 ? `0${typed}` : typed;
  if (!format.test(number)) return undefined;
  const check = VAT_CHECKS.get(country);
  if (check && !check(number)) return undefined;
  return `${country}${number}`;
}

/** The identifier a field holds; the input's `identifier` option. */
export type IdentifierKind = "iban" | "bic" | "vat_number" | "company_number";

/** The options of the identifier input a reading depends on. */
export interface IdentifierRule {
  identifier: IdentifierKind;
  /** `vat_number`: the country a number without its code is read in. */
  defaultCountry?: string;
  /** `company_number`: the country whose register the number belongs to. */
  country?: string;
}

const IDENTIFIER_READERS: Record<
  IdentifierKind,
  (value: string, rule: IdentifierRule) => string | undefined
> = {
  iban: readIban,
  bic: readBic,
  vat_number: (value, rule) => readVatNumber(value, rule.defaultCountry),
  company_number: (value, rule) =>
    isCompanyNumberCountry(rule.country)
      ? readCompanyNumber(value, rule.country)
      : undefined,
};

/**
 * The stored form of what was typed into an identifier input, or
 * `undefined` when it is not an identifier of the field's kind. The same
 * rules as the server's: keep in sync with
 * `base/data-types/internal/legal-identifiers` of `@antelopejs/interface-dms`.
 */
export function readIdentifier(
  value: string,
  rule: IdentifierRule,
): string | undefined {
  return IDENTIFIER_READERS[rule.identifier](value, rule);
}

/**
 * A stored identifier as it is printed: an IBAN in groups of four, a
 * company number as its country writes it, the others as stored.
 */
export function formatIdentifier(value: string, rule: IdentifierRule): string {
  if (rule.identifier === "iban") return formatIban(value);
  if (
    rule.identifier === "company_number" &&
    isCompanyNumberCountry(rule.country)
  ) {
    return formatCompanyNumber(value, rule.country);
  }
  return value;
}

/** The message key a refused identifier of `kind` shows. */
export function identifierErrorKey(kind: IdentifierKind): string {
  return `dms.field_errors.invalid_${kind}`;
}
