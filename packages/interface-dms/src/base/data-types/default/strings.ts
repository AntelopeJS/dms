/** Stable formatted-string data types. @packageDocumentation */
import type { ValueProxyOrValue } from "@antelopejs/interface-database";
import { z } from "zod";
import { FormComponents } from "../../form-schema";
import { DataType, RegisterDataType } from "../core";
import { DefaultDataCompareTypes } from "../compare-types";
import {
  EmailTypeOptions,
  ColorTypeOptions,
  PasswordTypeOptions,
  UrlTypeOptions,
  PhoneTypeOptions,
} from "./options";
import { ToE164 } from "../internal/phone-number";
import { type FilterArguments, filterText } from "../internal/text-filter";

const INVALID_PHONE_MESSAGE = "$dms.field_errors.invalid_phone";

/**
 * The `email` data type. A text that is no address is refused. It filters with
 * `contains` (the default), `is`, `is_not`, `not_contains`, `is_empty` and
 * `is_not_empty`.
 *
 * @docsApi
 */
@RegisterDataType("email")
export class EmailType extends DataType {
  constructor(public readonly options: EmailTypeOptions = {}) {
    super(
      [
        DefaultDataCompareTypes.Is,
        DefaultDataCompareTypes.IsNot,
        DefaultDataCompareTypes.Contains,
        DefaultDataCompareTypes.NotContains,
        DefaultDataCompareTypes.IsEmpty,
        DefaultDataCompareTypes.IsNotEmpty,
      ],
      DefaultDataCompareTypes.Contains,
      options,
    );
  }

  protected defaultInputComponent() {
    return FormComponents.InputEmail({
      placeholder: this.options.placeholder,
    });
  }

  getValidation() {
    return z.string().email();
  }
}

/**
 * The `color` data type: a hex colour of six digits (`#1f6feb`). The short form
 * (`#fff`) and a colour name are refused. It filters with `is` (the default),
 * `is_not`, `is_empty` and `is_not_empty`.
 *
 * @docsApi
 */
@RegisterDataType("color")
export class ColorType extends DataType {
  constructor(public readonly options: ColorTypeOptions = {}) {
    super(
      [
        DefaultDataCompareTypes.Is,
        DefaultDataCompareTypes.IsNot,
        DefaultDataCompareTypes.IsEmpty,
        DefaultDataCompareTypes.IsNotEmpty,
      ],
      DefaultDataCompareTypes.Is,
      options,
    );
  }

  protected defaultInputComponent() {
    return FormComponents.InputColor({
      placeholder: this.options.placeholder,
    });
  }

  getValidation() {
    return z.string().regex(/^#[0-9a-fA-F]{6}$/);
  }
}

/**
 * The `password` data type. It does not hash the value: the code that stores it
 * must. It has no compare mode, so a column of this type cannot be filtered.
 *
 * @docsApi
 */
@RegisterDataType("password")
export class PasswordType extends DataType {
  constructor(public readonly options: PasswordTypeOptions = {}) {
    super([], undefined, options);
  }

  protected defaultInputComponent() {
    return FormComponents.InputPassword({
      placeholder: this.options.placeholder,
      minLength: this.options.minLength,
      confirmPassword: this.options.confirmPassword,
      confirmPlaceholder: this.options.confirmPlaceholder,
    });
  }

  getValidation() {
    let schema = z.string();

    if (this.options.minLength !== undefined) {
      schema = schema.min(this.options.minLength);
    }

    return schema;
  }
}

/** Every scheme but those that run a script when their link is followed. */
const SCRIPTLESS_SCHEME = /^(?!(?:javascript|vbscript)$)/;

/**
 * The `url` data type: a full URL, its scheme included
 * (`https://example.com`). It refuses a `javascript:` or `vbscript:` URL. It
 * filters with `is` (the default), `is_not`, `is_empty` and `is_not_empty`.
 *
 * @docsApi
 */
@RegisterDataType("url")
export class UrlType extends DataType {
  constructor(public readonly options: UrlTypeOptions = {}) {
    super(
      [
        DefaultDataCompareTypes.Is,
        DefaultDataCompareTypes.IsNot,
        DefaultDataCompareTypes.IsEmpty,
        DefaultDataCompareTypes.IsNotEmpty,
      ],
      DefaultDataCompareTypes.Is,
      options,
    );
  }

  protected defaultInputComponent() {
    return FormComponents.InputText({
      placeholder: this.options.placeholder,
      preview: this.options.preview,
    });
  }

  getValidation() {
    return z.string().url({ protocol: SCRIPTLESS_SCHEME });
  }
}

/**
 * The `phone` data type. With `requiredPrefix` or `defaultCountry`, a number
 * that is not possible in its country is refused and a valid one is stored in
 * E.164: "0494 66 94 43" becomes "+32494669443" with `defaultCountry: "BE"`. The
 * schema is then asynchronous, so parse it with `safeParseAsync`.
 *
 * It filters with `contains` (the default), `is`, `is_not`, `not_contains`,
 * `is_empty` and `is_not_empty`.
 *
 * @docsApi
 */
@RegisterDataType("phone")
export class PhoneType extends DataType {
  constructor(public readonly options: PhoneTypeOptions = {}) {
    super(
      [
        DefaultDataCompareTypes.Is,
        DefaultDataCompareTypes.IsNot,
        DefaultDataCompareTypes.Contains,
        DefaultDataCompareTypes.NotContains,
        DefaultDataCompareTypes.IsEmpty,
        DefaultDataCompareTypes.IsNotEmpty,
      ],
      DefaultDataCompareTypes.Contains,
      options,
    );
  }

  protected defaultInputComponent() {
    return FormComponents.InputPhone({
      placeholder: this.options.placeholder,
      requiredPrefix: this.options.requiredPrefix,
      defaultCountry: this.options.defaultCountry,
    });
  }

  override filter(...args: FilterArguments): ValueProxyOrValue<boolean> {
    return filterText(this, args);
  }

  getValidation() {
    const { requiredPrefix, defaultCountry } = this.options;
    if (!requiredPrefix && !defaultCountry) return z.string();

    const country = requiredPrefix ? undefined : defaultCountry;
    return z.string().transform(async (value, context) => {
      const number = await ToE164(value, country);
      if (number) return number;
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: INVALID_PHONE_MESSAGE,
      });
      return z.NEVER;
    });
  }
}
