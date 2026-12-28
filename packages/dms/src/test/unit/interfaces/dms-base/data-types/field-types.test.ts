import { expect } from "chai";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { serializeType } from "@antelopejs/interface-dms/base/data-types";
import { FormComponents } from "@antelopejs/interface-dms/base/form";
import { defined } from "../../../../helpers/defined";

const ITEMS = [
  { label: "Low", value: "low", description: "When there is time" },
  { label: "High", value: "high" },
];

const componentOf = (type: { inputComponent(): { componentName: string } }) =>
  type.inputComponent().componentName;

type RepeaterOptions = NonNullable<
  Parameters<typeof FormComponents.InputRepeater>[0]
>;

function isRepeaterOptions(value: unknown): value is RepeaterOptions {
  return (
    value instanceof Object &&
    "columns" in value &&
    Array.isArray(value.columns)
  );
}

describe("[unit] interfaces/dms-base — SelectType display", () => {
  it("renders a dropdown by default, cards, segments or radios when asked", () => {
    const select = (display?: DefaultDataTypes.SelectTypeOptions["display"]) =>
      new DefaultDataTypes.SelectType({ items: ITEMS, display });

    expect(componentOf(select())).to.equal("dms-input-select");
    expect(componentOf(select("cards"))).to.equal("dms-choice-cards");
    expect(componentOf(select("segmented"))).to.equal("dms-segmented-select");
    expect(componentOf(select("radio"))).to.equal("dms-radio-group");
  });

  it("shows cards for a multiple select asked to pick one way", () => {
    const select = new DefaultDataTypes.SelectType({
      items: ITEMS,
      multiple: true,
      display: "segmented",
    });
    const component = select.inputComponent();
    expect(component.componentName).to.equal("dms-choice-cards");
    expect(component.options).to.deep.equal({ items: ITEMS, multiple: true });
  });

  it("passes the cards per row to the cards, and to no other display", () => {
    const select = (display: DefaultDataTypes.SelectTypeOptions["display"]) =>
      new DefaultDataTypes.SelectType({ items: ITEMS, display, columns: 3 });

    expect(select("cards").inputComponent().options).to.deep.equal({
      items: ITEMS,
      multiple: undefined,
      columns: 3,
    });
    expect(select("dropdown").inputComponent().options).to.not.have.property(
      "columns",
    );
    expect(
      select("cards").filterComponents().default.options,
    ).to.not.have.property("columns");
  });

  it("filters with a dropdown, whatever the form shows", () => {
    const select = new DefaultDataTypes.SelectType({
      items: ITEMS,
      display: "cards",
    });
    const filter = select.filterComponents().default;
    expect(filter.componentName).to.equal("dms-input-select");
    expect(filter.options).to.not.have.property("display");
  });
});

describe("[unit] interfaces/dms-base — BooleanType display", () => {
  it("renders a switch, a checkbox or a card with its texts", () => {
    const options = { label: "Owner", description: "Holds every permission" };
    expect(componentOf(new DefaultDataTypes.BooleanType())).to.equal(
      "dms-input-switch",
    );
    expect(
      new DefaultDataTypes.BooleanType({
        ...options,
        display: "checkbox",
      }).inputComponent().componentName,
    ).to.equal("dms-input-checkbox");
    const card = new DefaultDataTypes.BooleanType({
      ...options,
      display: "card",
      icon: "i-ph-crown",
    }).inputComponent();
    expect(card.componentName).to.equal("dms-boolean-card");
    expect(card.options).to.deep.equal({ ...options, icon: "i-ph-crown" });
  });
});

describe("[unit] interfaces/dms-base — StringType copyable", () => {
  it("shows a value to copy, and keeps a text input to filter it", () => {
    const type = new DefaultDataTypes.StringType({ copyable: true });
    expect(componentOf(type)).to.equal("dms-copyable-text");
    expect(type.filterComponents().default.componentName).to.equal(
      "dms-input-text",
    );
  });
});

describe("[unit] interfaces/dms-base — ArrayType", () => {
  const headers = () =>
    new DefaultDataTypes.ArrayType({
      of: {
        name: { type: new DefaultDataTypes.StringType(), required: true },
        value: new DefaultDataTypes.StringType(),
      },
      min: 1,
      max: 2,
      sortable: true,
      addLabel: "Add header",
    });

  it("validates a list of rows, each an object of its fields", () => {
    const validation = headers().getValidation();
    expect(
      validation.safeParse([{ name: "Accept", value: "*/*" }]).success,
    ).to.equal(true);
    expect(validation.safeParse([{ name: "", value: "x" }]).success).to.equal(
      false,
    );
    expect(validation.safeParse([{ value: "x" }]).success).to.equal(false);
    expect(validation.safeParse([]).success).to.equal(false);
    expect(
      validation.safeParse([{ name: "a" }, { name: "b" }, { name: "c" }])
        .success,
    ).to.equal(false);
  });

  it("renders a repeater, a column per field", () => {
    const component = headers().inputComponent();
    expect(component.componentName).to.equal("dms-input-repeater");
    const { options } = component;
    if (!isRepeaterOptions(options)) {
      throw new Error("The component carries no repeater options");
    }
    expect(
      options.columns.map(({ id, label, type }) => [id, label, type]),
    ).to.deep.equal([
      ["name", "name", "string"],
      ["value", "value", "string"],
    ]);
    expect(options.sortable).to.equal(true);
    expect(options.addLabel).to.equal("Add header");
  });

  it("hands each column its new-row value", () => {
    const { options } = new DefaultDataTypes.ArrayType({
      of: {
        unit: {
          type: new DefaultDataTypes.SelectType({ items: ITEMS }),
          defaultValue: "low",
        },
        quantity: { type: new DefaultDataTypes.NumberType(), defaultValue: 1 },
        price: new DefaultDataTypes.NumberType(),
      },
    }).inputComponent();
    if (!isRepeaterOptions(options)) {
      throw new Error("The component carries no repeater options");
    }
    expect(
      options.columns.map(({ id, defaultValue }) => [id, defaultValue]),
    ).to.deep.equal([
      ["unit", "low"],
      ["quantity", 1],
      ["price", undefined],
    ]);
  });
});

describe("[unit] interfaces/dms-base — KeyValueType", () => {
  it("validates an object of named values", () => {
    const validation = new DefaultDataTypes.KeyValueType().getValidation();
    expect(
      validation.safeParse({ "Content-Type": "application/json" }).success,
    ).to.equal(true);
    expect(validation.safeParse({ "": "x" }).success).to.equal(false);
    expect(validation.safeParse([["a", "b"]]).success).to.equal(false);
  });

  it("holds { value, enabled } per key when toggleable", () => {
    const validation = new DefaultDataTypes.KeyValueType({
      toggleable: true,
      valueType: new DefaultDataTypes.NumberType(),
    }).getValidation();
    expect(
      validation.safeParse({ retries: { value: 3, enabled: false } }).success,
    ).to.equal(true);
    expect(validation.safeParse({ retries: 3 }).success).to.equal(false);
  });
});

describe("[unit] interfaces/dms-base — SecretType", () => {
  it("is revealable and copyable unless told otherwise", () => {
    const component = new DefaultDataTypes.SecretType({
      rotateUrl: "/api/mailing/webhook/rotate",
    }).inputComponent();
    expect(component.componentName).to.equal("dms-input-secret");
    expect(component.options).to.include({
      revealable: true,
      copyable: true,
      rotateUrl: "/api/mailing/webhook/rotate",
    });
  });
});

describe("[unit] interfaces/dms-base — CodeType", () => {
  it("refuses JSON that does not parse, with the field error's key", () => {
    const validation = new DefaultDataTypes.CodeType({
      language: "json",
    }).getValidation();
    expect(validation.safeParse('{ "a": 1 }').success).to.equal(true);
    const refused = validation.safeParse("{ a: 1 }");
    expect(refused.success).to.equal(false);
    expect(refused.error?.issues[0]?.message).to.equal(
      "$dms.field_errors.invalid_json",
    );
  });

  it("stores any text in another language", () => {
    const validation = new DefaultDataTypes.CodeType({
      language: "sql",
    }).getValidation();
    expect(validation.safeParse("select * from").success).to.equal(true);
  });
});

describe("[unit] interfaces/dms-base — TagsType", () => {
  it("refuses an item that is no address, and more than max", () => {
    const validation = new DefaultDataTypes.TagsType({
      itemType: "email",
      max: 2,
    }).getValidation();
    expect(validation.safeParse(["a@b.co"]).success).to.equal(true);
    expect(validation.safeParse(["nope"]).success).to.equal(false);
    expect(
      validation.safeParse(["a@b.co", "c@d.co", "e@f.co"]).success,
    ).to.equal(false);
  });
});

describe("[unit] interfaces/dms-base — TagsType filter", () => {
  it("filters the rows holding a tag, typed as a text", () => {
    const tags = defined(serializeType(new DefaultDataTypes.TagsType()));
    expect(tags.compareModes).to.deep.equal([
      "array_contains_string",
      "is_empty",
      "is_not_empty",
    ]);
    expect(tags.defaultCompareMode).to.equal("array_contains_string");
    expect(tags.filterComponents.default).to.include({
      componentName: "dms-input-text",
    });
    expect(tags.filterComponents.is_empty).to.equal("noInput");
    expect(tags.inputComponent.componentName).to.equal("dms-input-tags");
  });
});

describe("[unit] interfaces/dms-base — a number's unit and a text's counter", () => {
  it("hands a number field its unit, and leaves the value a number", () => {
    const days = new DefaultDataTypes.NumberType({
      min: 0,
      suffix: "$billing.days",
    });
    expect(days.inputComponent().options).to.include({
      suffix: "$billing.days",
    });
    expect(days.getValidation().safeParse(30).success).to.equal(true);
    expect(
      new DefaultDataTypes.NumberType().inputComponent().options,
    ).to.include({ suffix: undefined });
  });

  it("asks a text field and a text area for their counter", () => {
    const name = new DefaultDataTypes.StringType({
      maxLength: 60,
      showCount: true,
    });
    expect(name.inputComponent().options).to.include({
      maxLength: 60,
      showCount: true,
    });
    const notes = new DefaultDataTypes.StringType({
      textarea: true,
      showCount: true,
    });
    expect(notes.inputComponent().componentName).to.equal("dms-input-textarea");
    expect(notes.inputComponent().options).to.include({ showCount: true });
  });

  it("hands a number, a percentage and a text field their width", () => {
    const estimate = new DefaultDataTypes.NumberType({ width: "compact" });
    expect(estimate.inputComponent().options).to.include({ width: "compact" });
    const share = new DefaultDataTypes.PercentageType({ width: "full" });
    expect(share.inputComponent().options).to.include({ width: "full" });
    const code = new DefaultDataTypes.StringType({ width: "compact" });
    expect(code.inputComponent().options).to.include({ width: "compact" });
    expect(
      new DefaultDataTypes.NumberType().inputComponent().options,
    ).to.include({ width: undefined });
  });
});

describe("[unit] interfaces/dms-base — the fallback of a type", () => {
  it("reaches the cells of a column, and never the input of a form (fails when the type drops it)", () => {
    for (const type of [
      new DefaultDataTypes.StringType({ fallback: "None" }),
      new DefaultDataTypes.NumberType({ fallback: "None" }),
      new DefaultDataTypes.TagsType({ fallback: "None" }),
    ]) {
      expect(serializeType(type)?.inputComponent.options).to.deep.include({
        fallback: "None",
      });
      expect(type.inputComponent().options).to.not.have.property("fallback");
    }
  });
});
