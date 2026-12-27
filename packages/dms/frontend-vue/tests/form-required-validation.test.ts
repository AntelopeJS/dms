import { describe, expect, it } from "vitest";
import { z } from "zod";
import { formJsonSchema } from "@antelopejs/interface-dms/base/internal/form-schema-components";
import { isString } from "../layers/dms-core/app/utils/type-check";
import {
  formIssueMessage,
  isBlankValue,
  REQUIRED_MESSAGE,
} from "../layers/dms-core/app/composables/useFormValidation";
import {
  type FormValidationField,
  type FormValidationIssue,
  unwrapUnionIssue,
  validateFormState,
} from "../layers/dms-ui/app/entries/composables/form/formValidation";
import { createBaseValidationSchema } from "../layers/dms-ui/app/entries/composables/form/useFormModel";
import { defined } from "./helpers/defined";

function roundTrip(
  fields: Record<string, z.ZodTypeAny>,
): z.ZodObject<Record<string, z.ZodTypeAny>> {
  return createBaseValidationSchema(formJsonSchema(z.object(fields)));
}

function optional(schema: z.ZodTypeAny): z.ZodTypeAny {
  return schema.nullable().optional();
}

function date(): z.ZodTypeAny {
  return z
    .union([
      z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?)?$/),
      z.date(),
    ])
    .transform((value) => (isString(value) ? new Date(value) : value));
}

function dateRange(): z.ZodTypeAny {
  return z.union([z.array(date()), z.object({ start: date(), end: date() })]);
}

function address(): z.ZodTypeAny {
  return z.object({
    streetName: z.string().min(1),
    houseNumber: z.string().optional(),
    postalCode: z.string().min(1),
    city: z.string().min(1),
    countryCode: z.string().length(2),
  });
}

const REQUIRED = "This field is required.";

const errorMap: z.core.$ZodErrorMap = (issue) =>
  formIssueMessage(issue, issue.input) === REQUIRED_MESSAGE
    ? REQUIRED
    : issue.message;

async function issuesOf(
  fieldsById: Record<string, z.ZodTypeAny>,
  fields: FormValidationField[],
  state: Parameters<typeof validateFormState>[1],
): Promise<FormValidationIssue[]> {
  const result = await validateFormState(roundTrip(fieldsById), state, {
    fields,
    requiredMessage: REQUIRED,
    locale: "en",
    parseParams: { error: errorMap },
  });
  return "issues" in result ? result.issues : [];
}

async function valueOf(
  fieldsById: Record<string, z.ZodTypeAny>,
  fields: FormValidationField[],
  state: Parameters<typeof validateFormState>[1],
) {
  const result = await validateFormState(roundTrip(fieldsById), state, {
    fields,
    requiredMessage: REQUIRED,
    locale: "en",
    parseParams: { error: errorMap },
  });
  return "value" in result ? result.value : undefined;
}

const required = (id: string, type?: string): FormValidationField => ({
  id,
  type,
  required: true,
});

describe("isBlankValue: what counts as empty, per type", () => {
  it.each([
    ["nothing", undefined, undefined],
    ["null", null, undefined],
    ["a blank text", "  ", undefined],
    ["no item", [], undefined],
    ["a cleared number", Number.NaN, undefined],
    ["an unpicked range", { start: undefined, end: undefined }, "date"],
    ["a range list of nothing", [undefined, undefined], "date"],
    ["an empty rich-text document", "<p></p>", "rich_text"],
    [
      "a rich-text document of spaces",
      "<p>&nbsp; </p><p><br></p>",
      "rich_text",
    ],
    [
      "an address of empty parts",
      { streetName: "", postalCode: "", city: "", countryCode: "" },
      "address",
    ],
    [
      "an image without a file",
      { key: "", alt: "", principal: false },
      "image",
    ],
    ["translations all blank", { en: "", fr: " " }, "string"],
    ["a list of no pair", {}, "key_value"],
  ])("%s is empty", (_label, value, type) => {
    expect(isBlankValue(value, type)).toBe(true);
  });

  it.each([
    ["zero", 0, "number"],
    ["false", false, "boolean"],
    ["a rich-text document with text", "<p>Hi</p>", "rich_text"],
    [
      "a rich-text document with only an image",
      '<p><img src="a"></p>',
      "rich_text",
    ],
    ["an address with a street", { streetName: "Rue", city: "" }, "address"],
    ["a picked date", "2026-10-02", "date"],
    ["a pair that is on", { debug: true }, "key_value"],
    ["a pair that is off", { debug: false }, "key_value"],
    ["a pair with no text", { region: "" }, "key_value"],
  ])("%s is a value", (_label, value, type) => {
    expect(isBlankValue(value, type)).toBe(false);
  });
});

describe("validateFormState: a pattern whose flags JSON Schema loses", () => {
  it("leaves it to the route and keeps the patterns without a flag (fails when the browser rebuilds the pattern without its flags)", async () => {
    const schemas = {
      name: z.string().regex(/^[\p{L} '-]+$/u),
      sku: z.string().regex(/^sku-\d+$/i),
      code: z.string().regex(/^[a-z]+$/),
    };
    const fields = Object.keys(schemas).map((id) => ({ id, required: false }));
    const issues = await issuesOf(schemas, fields, {
      name: "Élodie",
      sku: "SKU-42",
      code: "ABC",
    });
    expect(issues.map((issue) => issue.path[0])).toEqual(["code"]);
  });
});

describe("validateFormState: a required field left empty", () => {
  it("flags an unpicked date as required, not as an invalid value", async () => {
    const issues = await issuesOf(
      { due: date() },
      [required("due", "date")],
      {},
    );
    expect(issues).toEqual([{ message: REQUIRED, path: ["due"] }]);
  });

  it.each([
    ["a date", "date", date(), null],
    ["a date range", "date", dateRange(), { start: undefined, end: undefined }],
    ["a list of dates", "date", z.array(date()).min(1), []],
    ["a rich text", "rich_text", z.string().min(1), "<p></p>"],
    ["a number cleared to text", "number", z.number(), ""],
    ["a number cleared", "number", z.number(), Number.NaN],
    ["a select", "select", z.enum(["a", "b"]), undefined],
    ["a file", "file", z.string().min(1), ""],
    ["a gallery", "image", z.array(z.object({ key: z.string() })).min(1), []],
    ["a time", "string_time", z.number(), null],
  ])("flags %s as required", async (_label, type, schema, value) => {
    const issues = await issuesOf(
      { field: schema },
      [required("field", type)],
      { field: value },
    );
    expect(issues).toEqual([{ message: REQUIRED, path: ["field"] }]);
  });

  it("gives an empty address one required issue, not one per part", async () => {
    const issues = await issuesOf(
      { address: address() },
      [required("address", "address")],
      {
        address: { streetName: "", postalCode: "", city: "", countryCode: "" },
      },
    );
    expect(issues).toEqual([{ message: REQUIRED, path: ["address"] }]);
  });

  it("puts the error of a localized field on the language it shows", async () => {
    const issues = await issuesOf(
      { title: z.record(z.string(), z.string()) },
      [{ id: "title", type: "string", localized: true, required: true }],
      { title: { en: "", fr: "" } },
    );
    expect(issues).toEqual([{ message: REQUIRED, path: ["title", "en"] }]);
  });

  it("requires the fallback language of a localized field holding another one", async () => {
    const field: FormValidationField = {
      id: "title",
      type: "string",
      localized: true,
      fallbackLocale: "fr",
      required: false,
    };
    const fieldsById = { title: z.record(z.string(), z.string()).optional() };
    expect(
      await issuesOf(fieldsById, [field], { title: { en: "Range", fr: " " } }),
    ).toEqual([{ message: REQUIRED, path: ["title", "fr"] }]);
    expect(
      await valueOf(fieldsById, [field], { title: { en: "", fr: "Gamme" } }),
    ).toEqual({ title: { en: "", fr: "Gamme" } });
    expect(
      await valueOf(fieldsById, [field], { title: { en: "", fr: "" } }),
    ).toBeDefined();
  });

  it("puts the error of a required localized field on its fallback language", async () => {
    const issues = await issuesOf(
      { title: z.record(z.string(), z.string()) },
      [
        {
          id: "title",
          type: "string",
          localized: true,
          fallbackLocale: "fr",
          required: true,
        },
      ],
      { title: { en: "", fr: "" } },
    );
    expect(issues).toEqual([{ message: REQUIRED, path: ["title", "fr"] }]);
  });

  it("takes 0 as a value", async () => {
    const value = await valueOf(
      { count: z.number() },
      [required("count", "number")],
      { count: 0 },
    );
    expect(value).toEqual({ count: 0 });
  });

  it("lists the issues in the order of the fields", async () => {
    const issues = await issuesOf(
      { email: z.string().email(), due: date(), name: z.string().min(1) },
      [required("name"), required("email", "email"), required("due", "date")],
      { email: "nope" },
    );
    expect(issues.map((issue) => issue.path[0])).toEqual([
      "name",
      "email",
      "due",
    ]);
  });
});

describe("validateFormState: other errors", () => {
  it("names the missing part of a partly filled address", async () => {
    const issues = await issuesOf(
      { address: address() },
      [required("address", "address")],
      {
        address: {
          streetName: "Rue Neuve",
          postalCode: "",
          city: "Brussels",
          countryCode: "",
        },
      },
    );
    expect(issues).toEqual([
      { message: REQUIRED, path: ["address", "postalCode"] },
      { message: REQUIRED, path: ["address", "countryCode"] },
    ]);
  });

  it("names the missing end of a half-picked range", async () => {
    const issues = await issuesOf(
      { vacation: dateRange() },
      [required("vacation", "date")],
      { vacation: { start: "2026-10-01" } },
    );
    expect(issues).toEqual([{ message: REQUIRED, path: ["vacation", "end"] }]);
  });

  it("accepts a range as { start, end } or as a list", async () => {
    const fields = [required("vacation", "date")];
    for (const vacation of [
      { start: "2026-10-01", end: "2026-10-05" },
      ["2026-10-01", "2026-10-05"],
    ]) {
      expect(
        await issuesOf({ vacation: dateRange() }, fields, { vacation }),
      ).toEqual([]);
    }
  });

  it("keeps a type error once the field holds something", async () => {
    const issues = await issuesOf(
      { email: z.string().email() },
      [required("email", "email")],
      { email: "nope" },
    );
    expect(issues).toHaveLength(1);
    expect(defined(issues[0]).path).toEqual(["email"]);
    expect(defined(issues[0]).message).not.toBe(REQUIRED);
  });

  it.each<[string, Parameters<typeof createBaseValidationSchema>[0]]>([
    ["no schema", undefined],
    ["a schema of something else than an object", { type: "string" }],
  ])(
    "keeps every value of a form given %s (fails when the values are dropped from the save)",
    async (_label, schema) => {
      expect(
        await validateFormState(
          createBaseValidationSchema(schema),
          { name: "Grace" },
          { fields: [], requiredMessage: REQUIRED },
        ),
      ).toEqual({ value: { name: "Grace" } });
    },
  );
});

describe("validateFormState: an optional field left empty", () => {
  const optionalField = (id: string, type?: string): FormValidationField => ({
    id,
    type,
    required: false,
  });

  it("submits a cleared optional email as null instead of refusing it", async () => {
    const value = await valueOf(
      { email: optional(z.string().email()) },
      [optionalField("email", "email")],
      { email: "" },
    );
    expect(value).toEqual({ email: null });
  });

  it("submits an optional address of empty parts as null", async () => {
    const value = await valueOf(
      { address: optional(address()) },
      [optionalField("address", "address")],
      {
        address: { streetName: "", postalCode: "", city: "", countryCode: "" },
      },
    );
    expect(value).toEqual({ address: null });
  });

  it("keeps a blank optional text as it is when its type takes it", async () => {
    const value = await valueOf(
      { notes: optional(z.string()) },
      [optionalField("notes", "string")],
      { notes: "" },
    );
    expect(value).toEqual({ notes: "" });
  });

  it("reads a switch never touched as off", async () => {
    const value = await valueOf(
      { done: z.boolean() },
      [optionalField("done", "boolean")],
      {},
    );
    expect(value).toEqual({ done: false });
  });

  it("names the missing part of a partly filled optional address", async () => {
    const issues = await issuesOf(
      { address: optional(address()) },
      [optionalField("address", "address")],
      {
        address: {
          streetName: "Rue Neuve",
          postalCode: "1000",
          city: "",
          countryCode: "BE",
        },
      },
    );
    expect(issues).toEqual([{ message: REQUIRED, path: ["address", "city"] }]);
  });
});

describe("unwrapUnionIssue", () => {
  it("keeps a union issue when several branches are of the value's type", () => {
    const schema = z.union([z.string().email(), z.string().url()]);
    const result = schema.safeParse("nope");
    expect(result.success).toBe(false);
    const [issue] = defined(result.error).issues;
    expect(unwrapUnionIssue(defined(issue))).toEqual([issue]);
  });

  it("takes the issues of the one branch of the value's type", () => {
    const schema = z.union([z.object({ a: z.string() }), z.null()]);
    const result = schema.safeParse({});
    const issues = defined(result.error).issues.flatMap(unwrapUnionIssue);
    expect(issues.map((issue) => issue.path)).toEqual([["a"]]);
  });
});

describe("validateFormState: errors a control reports", () => {
  const DURATION = "Enter a duration such as 1h30m or 01:30.";

  it("refuses the field with the control's message, before required", async () => {
    const result = await validateFormState(
      roundTrip({ duration: z.number(), name: optional(z.string()) }),
      { duration: null },
      {
        fields: [
          required("duration", "string_time"),
          { id: "name", required: false },
        ],
        requiredMessage: REQUIRED,
        controlErrors: new Map([["duration", DURATION]]),
      },
    );
    expect("issues" in result && result.issues).toEqual([
      { message: DURATION, path: ["duration"] },
    ]);
  });

  it("leaves a field without one to the schema", async () => {
    const result = await validateFormState(
      roundTrip({ duration: optional(z.number()) }),
      { duration: 5 },
      {
        fields: [{ id: "duration", required: false }],
        requiredMessage: REQUIRED,
        controlErrors: new Map(),
      },
    );
    expect(result).toEqual({ value: { duration: 5 } });
  });
});

describe("validateFormState: a box to tick", () => {
  it("is missing until ticked when required", async () => {
    const fieldsById = { terms: z.literal(true) };
    const field = { ...required("terms", "boolean"), acceptance: true };
    expect(await issuesOf(fieldsById, [field], { terms: false })).toEqual([
      { message: REQUIRED, path: ["terms"] },
    ]);
    expect(await issuesOf(fieldsById, [field], {})).toEqual([
      { message: REQUIRED, path: ["terms"] },
    ]);
    expect(await valueOf(fieldsById, [field], { terms: true })).toEqual({
      terms: true,
    });
  });
});
