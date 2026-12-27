import { Controller } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import { expect } from "chai";
import {
  CreateDataType,
  getDataTypeId,
} from "@antelopejs/interface-dms/base/data-types";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { DefaultDataCompareTypes } from "@antelopejs/interface-dms/base/data-types/compare-types";
import { TableViewRoutes } from "@antelopejs/interface-dms/base/table-view/routes";

const DATA_TYPE_IDS = {
  number: "number",
  string: "string",
  date: "date",
  boolean: "boolean",
  select: "select",
  price: "price",
  percentage: "percentage",
  email: "email",
  password: "password",
  url: "url",
  phone: "phone",
  rich_text: "rich_text",
  string_time: "string_time",
  file: "file",
} as const;

const SELECT_ITEMS = [
  { value: "a", label: "A" },
  { value: "b", label: "B" },
];

describe("[unit] interfaces/dms-base/data-types/default-types", () => {
  describe("registration", () => {
    it("registers NumberType under the 'number' id", () => {
      const instance = new DefaultDataTypes.NumberType();
      expect(getDataTypeId(instance)).to.equal(DATA_TYPE_IDS.number);
    });

    it("registers StringType under the 'string' id", () => {
      const instance = new DefaultDataTypes.StringType();
      expect(getDataTypeId(instance)).to.equal(DATA_TYPE_IDS.string);
    });

    it("creates a NumberType via CreateDataType", () => {
      const instance = CreateDataType(DATA_TYPE_IDS.number);
      expect(instance).to.be.instanceOf(DefaultDataTypes.NumberType);
    });

    it("creates a StringType via CreateDataType", () => {
      const instance = CreateDataType(DATA_TYPE_IDS.string);
      expect(instance).to.be.instanceOf(DefaultDataTypes.StringType);
    });

    it("throws on unknown data type id", () => {
      expect(() => CreateDataType("unknown-type-xyz")).to.throw();
    });
  });

  describe("NumberType", () => {
    it("validates a plain number", () => {
      const type = new DefaultDataTypes.NumberType();
      const parsed = type.getValidation().safeParse(42);
      expect(parsed.success).to.equal(true);
    });

    it("rejects a string value", () => {
      const type = new DefaultDataTypes.NumberType();
      const parsed = type.getValidation().safeParse("not-a-number");
      expect(parsed.success).to.equal(false);
    });

    it("enforces min when provided", () => {
      const type = new DefaultDataTypes.NumberType({ min: 10 });
      expect(type.getValidation().safeParse(5).success).to.equal(false);
      expect(type.getValidation().safeParse(10).success).to.equal(true);
    });

    it("enforces max when provided", () => {
      const type = new DefaultDataTypes.NumberType({ max: 100 });
      expect(type.getValidation().safeParse(101).success).to.equal(false);
      expect(type.getValidation().safeParse(100).success).to.equal(true);
    });
  });

  describe("StringType", () => {
    it("accepts a plain string", () => {
      const type = new DefaultDataTypes.StringType();
      expect(type.getValidation().safeParse("hello").success).to.equal(true);
    });

    it("rejects a non-string value", () => {
      const type = new DefaultDataTypes.StringType();
      expect(type.getValidation().safeParse(42).success).to.equal(false);
    });

    it("enforces minLength", () => {
      const type = new DefaultDataTypes.StringType({ minLength: 3 });
      expect(type.getValidation().safeParse("ab").success).to.equal(false);
      expect(type.getValidation().safeParse("abc").success).to.equal(true);
    });

    it("enforces maxLength", () => {
      const type = new DefaultDataTypes.StringType({ maxLength: 5 });
      expect(type.getValidation().safeParse("123456").success).to.equal(false);
      expect(type.getValidation().safeParse("12345").success).to.equal(true);
    });
  });

  describe("BooleanType", () => {
    it("accepts true and false", () => {
      const type = new DefaultDataTypes.BooleanType();
      expect(type.getValidation().safeParse(true).success).to.equal(true);
      expect(type.getValidation().safeParse(false).success).to.equal(true);
    });

    it("rejects a non-boolean value", () => {
      const type = new DefaultDataTypes.BooleanType();
      expect(type.getValidation().safeParse("true").success).to.equal(false);
      expect(type.getValidation().safeParse(1).success).to.equal(false);
    });
  });
});

describe("[unit] interfaces/dms-base/data-types/default-types", () => {
  describe("EmailType", () => {
    it("accepts a valid email", () => {
      const type = new DefaultDataTypes.EmailType();
      expect(
        type.getValidation().safeParse("user@example.com").success,
      ).to.equal(true);
    });

    it("rejects an invalid email", () => {
      const type = new DefaultDataTypes.EmailType();
      expect(type.getValidation().safeParse("not-an-email").success).to.equal(
        false,
      );
    });
  });

  describe("UrlType", () => {
    it("accepts a valid url", () => {
      const type = new DefaultDataTypes.UrlType();
      expect(
        type.getValidation().safeParse("https://example.com").success,
      ).to.equal(true);
    });

    it("rejects a malformed url", () => {
      const type = new DefaultDataTypes.UrlType();
      expect(type.getValidation().safeParse("not a url").success).to.equal(
        false,
      );
    });

    it("rejects a url that runs a script however its scheme is written, and keeps the other schemes a project may store (fails when any url that parses is stored, or when only http and https are)", () => {
      const validation = new DefaultDataTypes.UrlType().getValidation();
      const accepted = (url: string) => validation.safeParse(url).success;
      for (const url of [
        "javascript:alert(1)",
        "JavaScript:alert(1)",
        "java\tscript:alert(1)",
        "vbscript:msgbox(1)",
      ]) {
        expect(accepted(url), url).to.equal(false);
      }
      for (const url of [
        "http://example.com/javascript:",
        "ftp://files.example/a",
        "mailto:ada@example.com",
        "data:image/png;base64,AA==",
      ]) {
        expect(accepted(url), url).to.equal(true);
      }
    });
  });

  describe("SelectType", () => {
    it("accepts a value that is in the items list", () => {
      const type = new DefaultDataTypes.SelectType({ items: SELECT_ITEMS });
      expect(type.getValidation().safeParse("a").success).to.equal(true);
    });

    it("rejects a value that is not in the items list", () => {
      const type = new DefaultDataTypes.SelectType({ items: SELECT_ITEMS });
      expect(type.getValidation().safeParse("c").success).to.equal(false);
    });

    it("accepts an array when multiple=true", () => {
      const type = new DefaultDataTypes.SelectType({
        items: SELECT_ITEMS,
        multiple: true,
      });
      expect(type.getValidation().safeParse(["a", "b"]).success).to.equal(true);
    });

    it("rejects an array with unknown values when multiple=true", () => {
      const type = new DefaultDataTypes.SelectType({
        items: SELECT_ITEMS,
        multiple: true,
      });
      expect(type.getValidation().safeParse(["a", "c"]).success).to.equal(
        false,
      );
    });

    it("rejects every value when it has no items", () => {
      const type = new DefaultDataTypes.SelectType();
      expect(type.getValidation().safeParse("").success).to.equal(false);
      expect(type.getValidation().safeParse("a").success).to.equal(false);
    });

    it("accepts only an empty array when multiple=true and it has no items", () => {
      const type = new DefaultDataTypes.SelectType({
        items: [],
        multiple: true,
      });
      expect(type.getValidation().safeParse([]).success).to.equal(true);
      expect(type.getValidation().safeParse(["a"]).success).to.equal(false);
    });
  });

  describe("PasswordType", () => {
    it("enforces minLength when provided", () => {
      const type = new DefaultDataTypes.PasswordType({ minLength: 8 });
      expect(type.getValidation().safeParse("short").success).to.equal(false);
      expect(type.getValidation().safeParse("longenough").success).to.equal(
        true,
      );
    });
  });
});

describe("[unit] interfaces/dms-base/data-types/default-types", () => {
  describe("PhoneType", () => {
    const parse = (
      type: InstanceType<typeof DefaultDataTypes.PhoneType>,
      value: string,
    ) => type.getValidation().safeParseAsync(value);

    it("keeps any string as typed without defaultCountry or requiredPrefix", async () => {
      const type = new DefaultDataTypes.PhoneType();
      expect(await parse(type, "0123456789")).to.deep.equal({
        success: true,
        data: "0123456789",
      });
      expect(await parse(type, "+32494 66 94 43")).to.deep.equal({
        success: true,
        data: "+32494 66 94 43",
      });
    });

    it("stores every common spelling of a number in E.164 with defaultCountry", async () => {
      const type = new DefaultDataTypes.PhoneType({ defaultCountry: "BE" });
      for (const typed of [
        "0494669443",
        "0494 66 94 43",
        "+32494 66 94 43",
        "+32 (0)494 66.94.43",
        "0032 494 66 94 43",
      ]) {
        expect(await parse(type, typed), typed).to.deep.equal({
          success: true,
          data: "+32494669443",
        });
      }
    });

    it("reads a prefixed number in its own country, not defaultCountry", async () => {
      const type = new DefaultDataTypes.PhoneType({ defaultCountry: "BE" });
      expect(await parse(type, "+33 1 23 45 67 89")).to.deep.equal({
        success: true,
        data: "+33123456789",
      });
    });

    it("refuses what is no possible number of its country", async () => {
      const type = new DefaultDataTypes.PhoneType({ defaultCountry: "BE" });
      for (const typed of ["", "12", "+32 494", "call 0494669443"]) {
        const result = await parse(type, typed);
        expect(result.success, typed).to.equal(false);
        expect(result.error?.issues[0]?.message).to.equal(
          "$dms.field_errors.invalid_phone",
        );
      }
    });

    it("refuses a national number with requiredPrefix, and stores an international one in E.164", async () => {
      const type = new DefaultDataTypes.PhoneType({ requiredPrefix: true });
      expect((await parse(type, "0123456789")).success).to.equal(false);
      expect((await parse(type, "+999999")).success).to.equal(false);
      expect(await parse(type, "+33 1 23 45 67 89")).to.deep.equal({
        success: true,
        data: "+33123456789",
      });
      expect(await parse(type, "0033123456789")).to.deep.equal({
        success: true,
        data: "+33123456789",
      });
    });

    it("hands defaultCountry to the input", () => {
      const type = new DefaultDataTypes.PhoneType({ defaultCountry: "BE" });
      expect(type.inputComponent().options).to.include({
        defaultCountry: "BE",
      });
    });
  });
});

describe("[unit] interfaces/dms-base/data-types/default-types", () => {
  describe("AddressType", () => {
    it("accepts a full valid address object", () => {
      const type = new DefaultDataTypes.AddressType();
      const result = type.getValidation().safeParse({
        streetName: "1 rue",
        city: "Paris",
        postalCode: "75000",
        countryCode: "FR",
      });
      expect(result.success).to.equal(true);
    });

    it("rejects an address with missing required fields", () => {
      const type = new DefaultDataTypes.AddressType();
      const result = type.getValidation().safeParse({
        streetName: "",
        city: "Paris",
        postalCode: "",
        countryCode: "FR",
      });
      expect(result.success).to.equal(false);
    });
  });

  describe("PriceType defaults", () => {
    it("extends NumberType and defaults min to 0", () => {
      const type = new DefaultDataTypes.PriceType();
      expect(type).to.be.instanceOf(DefaultDataTypes.NumberType);
      expect(type.getValidation().safeParse(-1).success).to.equal(false);
      expect(type.getValidation().safeParse(0).success).to.equal(true);
    });

    it("carries its currency to the description columns and cells read", () => {
      const type = new DefaultDataTypes.PriceType({ currency: "USD" });
      expect(type.inputComponent().options).to.deep.include({
        currency: "USD",
      });
      expect(type.getValidation().safeParse(-1).success).to.equal(false);
    });

    it("states no currency by default", () => {
      const type = new DefaultDataTypes.PriceType();
      expect(type.inputComponent().options).to.not.have.property("currency");
    });
  });

  describe("PercentageType defaults", () => {
    it("extends NumberType and bounds to [0, 1] by default", () => {
      const type = new DefaultDataTypes.PercentageType();
      expect(type.getValidation().safeParse(-0.01).success).to.equal(false);
      expect(type.getValidation().safeParse(0).success).to.equal(true);
      expect(type.getValidation().safeParse(1).success).to.equal(true);
      expect(type.getValidation().safeParse(1.01).success).to.equal(false);
    });
  });
});

describe("[unit] interfaces/dms-base/data-types/default-types", () => {
  describe("RelationType filterOnly", () => {
    class UnregisteredController extends Controller("/unregistered-relation") {
      declare name: string;
      declare _id: string;
      declare parentId: string;
    }
    const UNREGISTERED_CONTROLLER = UnregisteredController;

    it("keeps the relation compare modes whether or not filterOnly is set", () => {
      const filtering = new DefaultDataTypes.RelationType({
        dataApiController: UNREGISTERED_CONTROLLER,
        keyMapping: { label: "name", value: "_id" },
        filterOnly: true,
      });

      expect(filtering.compareModes).to.include(DefaultDataCompareTypes.Is);
      expect(filtering.compareModes).to.include(DefaultDataCompareTypes.IsNot);
      expect(filtering.defaultCompareMode).to.equal(DefaultDataCompareTypes.Is);
    });

    it("filters a multiple relation on whether its ids include the picked one", () => {
      const crew = new DefaultDataTypes.RelationType({
        dataApiController: UNREGISTERED_CONTROLLER,
        keyMapping: { label: "name", value: "_id" },
        multiple: true,
      });
      expect(crew.compareModes).to.deep.equal([
        DefaultDataCompareTypes.Include,
        DefaultDataCompareTypes.Exclude,
        DefaultDataCompareTypes.ArrayContainsString,
        DefaultDataCompareTypes.IsEmpty,
        DefaultDataCompareTypes.IsNotEmpty,
      ]);
      expect(crew.defaultCompareMode).to.equal(DefaultDataCompareTypes.Include);

      const tree = new DefaultDataTypes.CascaderRelationType({
        dataApiController: UNREGISTERED_CONTROLLER,
        keyMapping: { label: "name", value: "_id", parent: "parentId" },
        multiple: true,
      });
      expect(tree.compareModes).to.include(DefaultDataCompareTypes.Include);
      expect(tree.compareModes).to.not.include(DefaultDataCompareTypes.Is);
    });

    it("skips the Foreign join when filterOnly is set (raw scalar stays in /list)", () => {
      class Target {}
      const rel = new DefaultDataTypes.RelationType({
        dataApiController: UNREGISTERED_CONTROLLER,
        keyMapping: { label: "name", value: "_id" },
        filterOnly: true,
      });

      expect(() =>
        rel.decorateField(Target.prototype, "procedureId", {}),
      ).to.not.throw();

      const meta = GetMetadata(Target, DataAPIMeta);
      expect(meta.fields.procedureId?.foreign).to.equal(undefined);
    });

    it("engages the Foreign join when filterOnly is not set", () => {
      class Target {}
      const rel = new DefaultDataTypes.RelationType({
        dataApiController: UNREGISTERED_CONTROLLER,
        keyMapping: { label: "name", value: "_id" },
      });

      expect(() =>
        rel.decorateField(Target.prototype, "procedureId", {}),
      ).to.throw();
    });
  });
});

describe("[unit] interfaces/dms-base/data-types/default-types", () => {
  describe("RelationType filterBy", () => {
    class SiteController extends Controller("/relation-filter-site") {
      declare customer: string;
      declare region: string;
    }
    GetMetadata(SiteController, DataAPIMeta).filters.customer = () => true;
    const SITE_CONTROLLER = SiteController;

    it("accepts a filterBy field the related controller can filter on", () => {
      class Target {}
      const rel = new DefaultDataTypes.RelationType({
        dataApiController: SITE_CONTROLLER,
        filterBy: { field: "customer", from: "customer" },
        filterOnly: true,
      });

      expect(() =>
        rel.decorateField(Target.prototype, "site", {}),
      ).to.not.throw();
    });

    it("refuses a filterBy field the search route would drop", () => {
      class Target {}
      const rel = new DefaultDataTypes.RelationType({
        dataApiController: SITE_CONTROLLER,
        filterBy: { field: "region", from: "region" },
        filterOnly: true,
      });

      expect(() => rel.decorateField(Target.prototype, "site", {})).to.throw(
        /filterBy\.field "region" is not filterable on SiteController/,
      );
    });
  });

  describe("RelationType filter", () => {
    class SiteController extends Controller("/relation-fixed-filter-site") {
      declare isArchived: boolean;
      declare region: string;
    }
    const siteMeta = GetMetadata(SiteController, DataAPIMeta);
    siteMeta.filters.isArchived = () => true;
    siteMeta.endpoints.select = TableViewRoutes.Select;
    const ACTIVE = {
      accessorKey: "isArchived",
      mode: "ne",
      value: "true",
    } as const;

    it("hands its fixed filter to the picker it renders", () => {
      const rel = new DefaultDataTypes.RelationType({
        dataApiController: SiteController,
        filter: ACTIVE,
      });

      expect(rel.describedInputComponent().options).to.deep.include({
        filter: ACTIVE,
      });
    });

    it("refuses a filter field the search route would drop", () => {
      class Target {}
      const rel = new DefaultDataTypes.RelationType({
        dataApiController: SiteController,
        filter: { accessorKey: "region", mode: "is", value: "north" },
        filterOnly: true,
      });

      expect(() => rel.decorateField(Target.prototype, "site", {})).to.throw(
        /filter\.accessorKey "region" is not filterable on SiteController/,
      );
    });
  });

  describe("escapeRegex", () => {
    it("escapes regex special characters", () => {
      const escaped = DefaultDataCompareTypes.escapeRegex(
        "a.b*c+d?e^f$g{h}i(j)k|l[m]n\\o",
      );
      expect(escaped).to.equal(
        "a\\.b\\*c\\+d\\?e\\^f\\$g\\{h\\}i\\(j\\)k\\|l\\[m\\]n\\\\o",
      );
    });

    it("returns the same string if no special characters", () => {
      expect(DefaultDataCompareTypes.escapeRegex("abc123")).to.equal("abc123");
    });

    it("handles an empty string", () => {
      expect(DefaultDataCompareTypes.escapeRegex("")).to.equal("");
    });
  });
});

describe("[unit] interfaces/dms-base/data-types — a date that does not exist", () => {
  it("refuses it and keeps the dates that do (fails when a day is only checked by its shape, as `new Date` then stores another one)", () => {
    const schema = new DefaultDataTypes.DateType().getValidation();
    const accepted = [
      "2028-02-29",
      "2026-02-28T23:59:59",
      "2026-02-28T23:59:59.000Z",
      "2026-02-29",
      "2026-13-45",
      "2026-02-30T10:00:00Z",
      "2026-02-28T25:00:00Z",
    ].filter((text) => schema.safeParse(text).success);
    expect(accepted).to.deep.equal([
      "2028-02-29",
      "2026-02-28T23:59:59",
      "2026-02-28T23:59:59.000Z",
    ]);
  });
});
