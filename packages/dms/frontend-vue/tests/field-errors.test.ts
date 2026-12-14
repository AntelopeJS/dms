import { describe, expect, it } from "vitest";
import {
  apiErrorText,
  describeApiError,
  resolveFieldErrors,
} from "../layers/dms-core/app/composables/useFieldErrors";
import { resolveApiMessage } from "../layers/dms-core/app/composables/translation/useTranslation";

const FIELDS = ["name", "email", "password"] as const;

/** What `assertValidation` answers: the ZodError's issues, as plain text. */
const zodBody = (issues: unknown[]) => JSON.stringify(issues, null, 2);

describe("resolveFieldErrors", () => {
  registerMappedFieldErrorTests();
  registerZod3IssueTests();
  registerStructuredFieldErrorTests();
  registerServerSentenceTests();
  registerUnmatchedFieldErrorTests();
});

describe("describeApiError", () => {
  it("words a toast from the body, its message or its first issue", () => {
    expect(describeApiError({ data: "error.rate_limited" })).toBe(
      "error.rate_limited",
    );
    expect(describeApiError({ data: { message: "$key" } })).toBe("$key");
    expect(
      describeApiError({
        data: zodBody([{ code: "custom", message: "$first", path: ["x"] }]),
      }),
    ).toBe("$first");
  });

  it("falls back to the generic server error without a body", () => {
    expect(describeApiError(new Error("down"))).toBe("error.500.description");
    expect(apiErrorText(new Error("down"))).toBeUndefined();
  });
});

describe("resolveApiMessage", () => {
  const translate = (
    key: string,
    params: Parameters<Parameters<typeof resolveApiMessage>[0]>[1],
  ) =>
    key === "page.error.budget_max" ? `At most ${String(params.max)}` : key;

  it("fills the translation's placeholders with the params", () => {
    expect(
      resolveApiMessage(translate, "$page.error.budget_max", { max: 5000 }),
    ).toBe("At most 5000");
  });

  it("keeps an untranslated message as it came", () => {
    expect(resolveApiMessage(translate, "Too big", { max: 1 })).toBe("Too big");
  });
});

function registerMappedFieldErrorTests() {
  it("ties a mapped API code to its field, with the code as message", () => {
    expect(
      resolveFieldErrors(
        { statusCode: 400, data: "error.invalid_current_password" },
        {
          fields: ["currentPassword"],
          codes: { "error.invalid_current_password": "currentPassword" },
        },
      ),
    ).toEqual({
      fields: [
        {
          field: "currentPassword",
          message: "error.invalid_current_password",
        },
      ],
      hasUnmatched: false,
    });
  });

  it("preserves the server code and a mapped fallback separately", () => {
    const resolution = resolveFieldErrors(
      { statusCode: 409, data: "$page.settings.roles.error.name_taken" },
      {
        fields: ["name"],
        codes: {
          "page.settings.roles.error.name_taken": {
            field: "name",
            message: "own.key",
          },
        },
      },
    );
    expect(resolution.fields).toEqual([
      {
        field: "name",
        message: "$page.settings.roles.error.name_taken",
        fallbackKey: "own.key",
      },
    ]);
  });

  it("accepts a mapped code on a 401, as a refused two-factor code is", () => {
    expect(
      resolveFieldErrors(
        { statusCode: 401, data: "error.invalid_2fa_code" },
        { fields: ["code"], codes: { "error.invalid_2fa_code": "code" } },
      ).fields,
    ).toEqual([{ field: "code", message: "error.invalid_2fa_code" }]);
  });

  it("reads the zod issues of a 400, generic messages for zod's prose", () => {
    const error = {
      statusCode: 400,
      data: zodBody([
        {
          origin: "string",
          code: "invalid_format",
          format: "email",
          message: "Invalid email address",
          path: ["email", 0],
        },
        {
          code: "custom",
          message: "$page.settings.members.invite.roles_required",
          path: ["roles"],
        },
        {
          origin: "string",
          code: "too_small",
          minimum: 1,
          message: "Too small: expected string to have >=1 characters",
          path: ["name"],
        },
      ]),
    };
    expect(
      resolveFieldErrors(error, { fields: ["email", "roles", "name"] }),
    ).toEqual({
      fields: [
        {
          field: "email",
          message: "$dms.field_errors.invalid_email",
          path: "email.0",
        },
        {
          field: "roles",
          message: "$page.settings.members.invite.roles_required",
        },
        { field: "name", message: "$dms.field_errors.required" },
      ],
      hasUnmatched: false,
    });
  });
}

function registerZod3IssueTests() {
  it("words a module's zod 3 issues as it words zod 4's, never a typed number as required", () => {
    const error = {
      statusCode: 400,
      data: zodBody([
        {
          validation: "email",
          code: "invalid_string",
          message: "Invalid email",
          path: ["email"],
        },
        {
          code: "too_small",
          minimum: 1,
          type: "number",
          inclusive: true,
          message: "Number must be greater than or equal to 1",
          path: ["quantity"],
        },
      ]),
    };
    expect(
      resolveFieldErrors(error, { fields: ["email", "quantity"] }),
    ).toEqual({
      fields: [
        { field: "email", message: "$dms.field_errors.invalid_email" },
        { field: "quantity", message: "$dms.field_errors.too_small" },
      ],
      hasUnmatched: false,
    });
  });
}

function registerStructuredFieldErrorTests() {
  it("keeps the first issue of a field and flags issues on unknown keys", () => {
    const error = {
      statusCode: 400,
      data: [
        { code: "too_big", message: "Too long", path: ["name"] },
        { code: "custom", message: "$second", path: ["name"] },
        { code: "custom", message: "$hidden", path: ["internal"] },
      ],
    };
    expect(resolveFieldErrors(error, { fields: FIELDS })).toEqual({
      fields: [{ field: "name", message: "$dms.field_errors.too_long" }],
      hasUnmatched: true,
    });
  });

  it("reads a { field, message, values } body", () => {
    const error = {
      statusCode: 409,
      data: {
        message: "$page.settings.members.invite.already_member",
        field: "emails",
        values: ["a@test.local", 3],
      },
    };
    expect(resolveFieldErrors(error, { fields: ["emails"] }).fields).toEqual([
      {
        field: "emails",
        message: "$page.settings.members.invite.already_member",
        values: ["a@test.local"],
      },
    ]);
  });

  it("reads the params of a { field, message, params } body", () => {
    const error = {
      statusCode: 400,
      data: {
        message: "$page.campaigns.error.budget_max",
        field: "budget",
        params: { max: 5000, currency: "EUR", nested: { no: 1 } },
      },
    };
    expect(resolveFieldErrors(error, { fields: ["budget"] }).fields).toEqual([
      {
        field: "budget",
        message: "$page.campaigns.error.budget_max",
        values: undefined,
        params: { max: 5000, currency: "EUR" },
      },
    ]);
  });

  it("reads the data API's missing and invalid field lists", () => {
    expect(
      resolveFieldErrors(
        {
          statusCode: 400,
          data: { code: "missing_mandatory_fields", fields: ["name", "email"] },
        },
        { fields: FIELDS },
      ).fields,
    ).toEqual([
      { field: "name", message: "$dms.field_errors.required" },
      { field: "email", message: "$dms.field_errors.required" },
    ]);
    expect(
      resolveFieldErrors(
        {
          statusCode: 400,
          data: { code: "invalid_field_types", fields: ["password"] },
        },
        { fields: FIELDS },
      ).fields,
    ).toEqual([{ field: "password", message: "$dms.field_errors.invalid" }]);
  });

  it("shows the key the data API names for a field, the generic one for a field without", () => {
    expect(
      resolveFieldErrors(
        {
          statusCode: 400,
          data: {
            code: "invalid_field_types",
            fields: ["name", "email", "password"],
            messages: {
              name: "$dms.field_errors.too_many_decimals",
              password: "not a key",
            },
          },
        },
        { fields: FIELDS },
      ).fields,
    ).toEqual([
      { field: "name", message: "$dms.field_errors.too_many_decimals" },
      { field: "email", message: "$dms.field_errors.invalid" },
      { field: "password", message: "$dms.field_errors.invalid" },
    ]);
  });

  it("reads a `field: message` text", () => {
    expect(
      resolveFieldErrors(
        { statusCode: 400, data: "name: String must contain 1 character(s)" },
        { fields: FIELDS },
      ).fields,
    ).toEqual([{ field: "name", message: "$dms.field_errors.invalid" }]);
  });

  it.each([
    ["a network failure", new Error("fetch failed")],
    ["a 403", { statusCode: 403, data: "error.forbidden" }],
    ["a 429", { status: 429, data: "error.rate_limited" }],
    ["a 500", { statusCode: 500, data: "error.invalid_current_password" }],
  ])("never ties %s to a field", (_label, error) => {
    expect(
      resolveFieldErrors(error, {
        fields: ["currentPassword"],
        codes: { "error.invalid_current_password": "currentPassword" },
      }),
    ).toEqual({ fields: [], hasUnmatched: true });
  });
}

function registerUnmatchedFieldErrorTests() {
  it("leaves an unmapped code to the toast", () => {
    expect(
      resolveFieldErrors(
        { statusCode: 409, data: "$page.settings.roles.error.in_use" },
        { fields: ["name"] },
      ),
    ).toEqual({ fields: [], hasUnmatched: true });
  });

  it("ignores a field the form does not show", () => {
    expect(
      resolveFieldErrors(
        { statusCode: 400, data: { field: "secret", message: "$x" } },
        { fields: FIELDS },
      ),
    ).toEqual({ fields: [], hasUnmatched: true });
  });
}

function registerServerSentenceTests() {
  it("keeps the server's own sentence of a { field, text } body, a key or not", () => {
    const sentence = "DE89 3704 is not a valid IBAN.";
    expect(
      resolveFieldErrors(
        { statusCode: 400, data: { field: "iban", text: ` ${sentence} ` } },
        { fields: ["iban"] },
      ).fields,
    ).toEqual([
      {
        field: "iban",
        message: "$dms.field_errors.invalid",
        text: sentence,
        values: undefined,
      },
    ]);
    expect(
      resolveFieldErrors(
        {
          statusCode: 409,
          data: { field: "iban", message: "$app.iban_taken", text: sentence },
        },
        { fields: ["iban"] },
      ).fields,
    ).toEqual([
      {
        field: "iban",
        message: "$app.iban_taken",
        text: sentence,
        values: undefined,
      },
    ]);
  });

  it("refuses a blank text as the only reason of a { field, text } body", () => {
    expect(
      resolveFieldErrors(
        { statusCode: 400, data: { field: "iban", text: "  " } },
        { fields: ["iban"] },
      ),
    ).toEqual({ fields: [], hasUnmatched: true });
  });

  it("carries the body's text onto a mapped code", () => {
    expect(
      resolveFieldErrors(
        {
          statusCode: 409,
          data: { message: "error.name_taken", text: "Sales is taken." },
        },
        { fields: ["name"], codes: { "error.name_taken": "name" } },
      ).fields,
    ).toEqual([
      { field: "name", message: "error.name_taken", text: "Sales is taken." },
    ]);
  });
}
