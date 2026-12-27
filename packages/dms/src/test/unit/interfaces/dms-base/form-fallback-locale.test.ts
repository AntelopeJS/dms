import { Controller } from "@antelopejs/interface-api";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  ModelReference,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  LocalizationModifier,
  Localized,
  Model,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { adaptFieldValidationSchema } from "@antelopejs/interface-dms/base/form-schema";
import {
  type FormField,
  type FormFieldOrGroup,
  isFieldGroup,
} from "@antelopejs/interface-dms/base/form-types";
import {
  Column,
  TableViewMeta,
} from "@antelopejs/interface-dms/base/table-view/meta";
import { TableViewRoutes } from "@antelopejs/interface-dms/base/table-view/routes";
import { GetMetadata } from "@antelopejs/interface-core";
import { z } from "zod";
import { withFallbackLocale } from "@antelopejs/interface-dms/base/internal/form-schema-validation";

const SCHEMA = "form-fallback-locale-test";
const TABLE = "ranges";

@RegisterTable(TABLE, SCHEMA)
class Range extends Table.with(LocalizationModifier) {
  @Localized({ fallbackLocale: "en" })
  @Field("string")
  declare name: string;
  @Localized()
  @Field("string")
  declare note: string;
  @Field("string")
  declare code: string;
}
class RangeModel extends BasicDataModel(Range, TABLE) {}

@RegisterDataController()
class RangeAPI extends DataController(
  Range,
  TableViewRoutes.All,
  Controller("/form-fallback-locale-test"),
) {
  @ModelReference()
  @Model(RangeModel)
  declare model: RangeModel;

  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare name: string;

  @Column({ name: "Note", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare note: string;

  @Column({ name: "Code", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare code: string;
}

function ungrouped(entry: FormFieldOrGroup): FormField {
  if (isFieldGroup(entry)) throw new Error("expected an ungrouped field");
  return entry;
}

function formFields(): Map<string, FormField> {
  const fields = GetMetadata(RangeAPI, TableViewMeta)
    .getFormFields("new")
    .map(ungrouped);
  return new Map(fields.map((field) => [field.id, field]));
}

describe("[unit] interfaces/dms-base/form-fallback-locale — the fallback language of a localized field, required in its generated form as soon as any language is filled, as the form learns it from `@Localized` and the server refuses a value missing it", () => {
  it("gives a localized field the fallback locale its column declares", () => {
    expect(formFields().get("name")?.fallbackLocale).to.equal("en");
    expect(formFields().get("note")?.fallbackLocale).to.equal(undefined);
    expect(formFields().get("code")?.fallbackLocale).to.equal(undefined);
  });

  it("refuses a value filling another language but not the fallback one", () => {
    const schema = adaptFieldValidationSchema(z.string(), {
      localized: true,
      fallbackLocale: "en",
    });
    const refused = schema.safeParse({ en: " ", fr: "Gamme" });
    expect(refused.success).to.equal(false);
    expect(refused.error?.issues.map(({ path }) => path)).to.deep.equal([
      ["en"],
    ]);
    expect(schema.safeParse({ en: "Range", fr: "" }).success).to.equal(true);
    expect(schema.safeParse({ en: "", fr: "" }).success).to.equal(true);
    expect(schema.safeParse(null).success).to.equal(true);
  });

  it("leaves a value that is no language map to the schema it wraps", () => {
    const schema = withFallbackLocale(
      z.record(z.string(), z.string()).or(z.null()),
      "en",
    );
    expect(schema.safeParse(null).success).to.equal(true);
  });

  it("accepts a language left blank whatever the type, and still reports a bad one with the type's own message (fails when a blank language goes through the type's schema)", () => {
    const types = {
      "https://example.com": new DefaultDataTypes.UrlType(),
      "ana@example.com": new DefaultDataTypes.EmailType(),
      abcd: new DefaultDataTypes.StringType({ minLength: 3 }),
    };
    for (const [valid, type] of Object.entries(types)) {
      const schema = adaptFieldValidationSchema(type.getValidation(), {
        localized: true,
        fallbackLocale: "en",
      });
      expect(schema.safeParse({ en: valid, fr: "" }).success).to.equal(true);
      const refused = schema.safeParse({ en: valid, fr: "x" });
      expect(refused.error?.issues.map(({ path }) => path)).to.deep.equal([
        ["fr"],
      ]);
      expect(refused.error?.issues[0]?.message).to.equal(
        type.getValidation().safeParse("x").error?.issues[0]?.message,
      );
    }
  });

  it("refuses a required value that holds nothing: no language, or a file without a key (fails when only a text and a list are checked)", async () => {
    const required = { required: true } as const;
    const localized = adaptFieldValidationSchema(z.string(), {
      ...required,
      localized: true,
    });
    const file = adaptFieldValidationSchema(
      new DefaultDataTypes.FileType().getValidation(),
      required,
    );
    const flag = adaptFieldValidationSchema(z.boolean(), required);
    const passes = (schema: z.ZodTypeAny, values: unknown[]) =>
      Promise.all(
        values.map(async (value) => {
          const { success } = await schema.safeParseAsync(value);
          return success;
        }),
      );
    expect(
      await passes(localized, [
        {},
        { en: "", fr: " " },
        { en: "", fr: "Gamme" },
      ]),
    ).to.deep.equal([false, false, true]);
    expect(await passes(file, ["", "uploads/a.pdf"])).to.deep.equal([
      false,
      true,
    ]);
    expect(await passes(flag, [false, true])).to.deep.equal([true, true]);
  });
});
