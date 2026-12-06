import { expect } from "chai";
import { registeredDataTypeIds } from "@antelopejs/interface-dms/component-options/internal/data-type-registry";
import {
  compileSpec,
  type Json,
  type MockupIssue,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import { agentText } from "../../helpers/mockup";

const DEMO = mockupNameSchema.parse("demo");

const ROWS = [{ _id: "o1", customer: "Acme", total: 120, supplier: "Bolt" }];

const AT = "/pages/0/tree/0/options";

function issuesOf(node: Json): MockupIssue[] {
  const spec = {
    version: 1,
    pages: [
      { id: "home", title: "Home", fixtures: { orders: ROWS }, tree: [node] },
    ],
  };
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec).issues;
}

function table(options: Record<string, Json>): Json {
  return {
    type: "TableView",
    options: {
      caption: "Orders",
      fetchUrl: "fixture:orders",
      columns: { customer: { type: "string" }, total: { type: "number" } },
      ...options,
    },
  };
}

const NO_PHOTO =
  'the table has no column "photo"; its columns are customer, total';

function customAction(action: Json): Json {
  return table({ rowActions: { custom: [action] } });
}

describe("[unit] mockup issues: a column a table option names", () => {
  const columnReferences: [string, Record<string, Json>, string][] = [
    [
      "card.fields",
      { card: { fields: ["customer", "photo"] } },
      "/card/fields/1",
    ],
    [
      "expandable.fields",
      { expandable: { fields: ["photo"] } },
      "/expandable/fields/0",
    ],
    [
      "an expandable field's key",
      { expandable: { fields: [{ key: "photo", label: "Photo" }] } },
      "/expandable/fields/0/key",
    ],
    ["labelKey", { labelKey: "photo" }, "/labelKey"],
    [
      "a quick filter",
      { quickFilters: [{ field: "photo" }] },
      "/quickFilters/0/field",
    ],
    [
      "a tab's filter",
      {
        tabs: [
          { id: "all", label: "All" },
          {
            id: "p",
            label: "P",
            filter: { accessorKey: "photo", mode: "is", value: "x" },
          },
        ],
      },
      "/tabs/1/filter/accessorKey",
    ],
  ];
  for (const [name, options, at] of columnReferences) {
    it(`refuses ${name} naming no column at that key, listing the columns (fails when the refusal stops at the options and names the rows URL)`, () => {
      expect(agentText(issuesOf(table(options)))).to.deep.equal([
        { path: `${AT}${at}`, message: NO_PHOTO },
      ]);
    });
  }
});

describe("[unit] mockup issues: unknown keys and types list the allowed ones", () => {
  it("refuses an unknown cell display option, listing the options the display takes (fails when the message only names the key)", () => {
    const issues = issuesOf(
      table({
        columns: {
          customer: {
            type: "string",
            display: {
              type: "two_line",
              options: { subtitleField: "supplier" },
            },
          },
        },
      }),
    );

    expect(agentText(issues)).to.deep.equal([
      {
        path: `${AT}/columns/customer/display/options`,
        message:
          'Unrecognized key: "subtitleField"; the keys are primaryField, subField, subTone, emptyLabel',
      },
    ]);
  });

  it("refuses an unknown column key and an unknown table key, each listing the keys it takes (fails when the message only names the key)", () => {
    const issues = issuesOf(
      table({
        titel: "Orders",
        columns: { customer: { type: "string", label: "x" } },
      }),
    );

    expect(issues.map((issue) => issue.path)).to.deep.equal([
      `${AT}/columns/customer`,
      AT,
    ]);
    expect(issues[0].message).to.match(
      /^Unrecognized key: "label"; the keys are name, description, type, /,
    );
    expect(issues[1].message).to.match(
      /^Unrecognized key: "titel"; the keys are /,
    );
    expect(issues[1].message).to.contain("caption, ");
  });

  it("refuses an unknown key of a spec page, listing the keys a page takes (fails when the spec parse answers zod's message alone)", () => {
    const read = parseSpec(
      JSON.stringify({
        version: 1,
        pages: [{ id: "home", title: "Home", tree: [], titel: "Home" }],
      }),
    );

    expect(read.ok).to.equal(false);
    const issues = read.ok ? [] : read.issues;
    expect(issues.map((issue) => issue.path)).to.deep.equal(["/pages/0"]);
    expect(issues[0].message).to.match(
      /^Unrecognized key: "titel"; the keys are /,
    );
    expect(issues[0].message).to.contain("title, ");
  });

  it("refuses an unknown column type and an unknown form field type, listing the registered data types (fails when the message only names the type)", () => {
    const types = registeredDataTypeIds().join(", ");

    expect(types).to.contain("string, ");
    expect(
      agentText(issuesOf(table({ columns: { customer: { type: "strng" } } }))),
    ).to.deep.equal([
      {
        path: `${AT}/columns/customer/type`,
        message: `no data type is registered as "strng"; the data types are ${types}`,
      },
    ]);
    expect(
      agentText(
        issuesOf({
          type: "Form",
          options: { fields: [{ id: "a", type: "strng" }] },
        }),
      ),
    ).to.deep.equal([
      {
        path: `${AT}/fields/0/type`,
        message: `no data type is registered as "strng"; the data types are ${types}`,
      },
    ]);
  });
});

describe("[unit] mockup issues: a missing key the factory needs", () => {
  it("refuses a form field with a component and no type at its type (fails when it answers Invalid input on the field)", () => {
    const issues = issuesOf({
      type: "Form",
      options: {
        sections: [
          {
            id: "main",
            label: "Main",
            fields: [
              {
                id: "a",
                component: { componentName: "dms-input-text", options: {} },
              },
            ],
          },
        ],
      },
    });

    expect(agentText(issues)).to.deep.equal([
      {
        path: `${AT}/sections/0/fields/0/type`,
        message:
          'a form field needs its type, a data type id such as "string", even beside its component',
      },
    ]);
  });

  it("refuses a custom row action with no target at its target, listing the target types (fails when the factory's exception reaches the author)", () => {
    expect(agentText(issuesOf(customAction({ label: "Ping" })))).to.deep.equal([
      {
        path: `${AT}/rowActions/custom/0/target`,
        message:
          "a custom row action needs a target, an object whose type is one of drawer, modal, sidePanel, page, external, quickAction, api, exportJob, download",
      },
    ]);
  });

  it("refuses a custom row action whose target type is unknown at that type (fails when the action is built with a target the dashboard cannot run)", () => {
    expect(
      agentText(
        issuesOf(
          customAction({ label: "Ping", target: { type: "rest", url: "/x" } }),
        ),
      ),
    ).to.deep.equal([
      {
        path: `${AT}/rowActions/custom/0/target/type`,
        message:
          '"rest" is not an action target type; the types are drawer, modal, sidePanel, page, external, quickAction, api, exportJob, download',
      },
    ]);
  });

  it("refuses a popup field with no inputComponent at that field, naming confirm.fields[i] (fails when the factory's exception is reported on the whole table)", () => {
    const issues = issuesOf(
      customAction({
        label: "Ready",
        target: { type: "api", url: "/x", method: "POST" },
        confirm: {
          title: "Ready",
          fields: [
            {
              id: "note",
              label: "Note",
              type: "string",
              inputComponent: { componentName: "dms-input-text", options: {} },
            },
            { id: "count", label: "Parcels", type: "number" },
          ],
        },
      }),
    );

    expect(agentText(issues)).to.deep.equal([
      {
        path: `${AT}/rowActions/custom/0/confirm/fields/1/inputComponent`,
        message:
          'confirm.fields[1] needs an inputComponent, { "componentName": "dms-input-text", "options": {} }: a popup field does not take its input from its type',
      },
    ]);
  });

  it("builds a custom row action with a target and a popup field with its inputComponent (fails when the checks refuse a valid action)", () => {
    expect(
      issuesOf(
        customAction({
          label: "Ready",
          target: { type: "api", url: "/x", method: "POST" },
          confirm: {
            title: "Ready",
            fields: [
              {
                id: "count",
                label: "Parcels",
                type: "number",
                inputComponent: {
                  componentName: "dms-input-text",
                  options: {},
                },
              },
            ],
          },
        }),
      ),
    ).to.deep.equal([]);
  });
});
