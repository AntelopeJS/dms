import { expect } from "chai";
import { CreateDataType } from "@antelopejs/interface-dms/base/data-types";
import { Form } from "@antelopejs/interface-dms/base/form-schema";
import { registeredDataTypeIds } from "@antelopejs/interface-dms/component-options/internal/data-type-registry";
import { z } from "zod";
import {
  type CompiledSpec,
  compileSpec,
  type Json,
  type JsonObject,
  jsonObjectSchema,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import { agentText } from "../../helpers/mockup";

const DEMO = mockupNameSchema.parse("demo");

function compile(tree: Json[], fixtures: Json = {}): CompiledSpec {
  const spec = {
    version: 1,
    pages: [{ id: "home", title: "Home", fixtures, tree }],
  };
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

const fieldsSchema = z.object({ fields: z.array(jsonObjectSchema) });

function compiledFields(compiled: CompiledSpec): JsonObject[] {
  return fieldsSchema.parse(compiled.pages[0].tree[0].options).fields;
}

/** The `component` the real `Form` factory serializes for a field of `type`. */
function factoryComponent(type: string): Json | undefined {
  const built = Form({
    fields: [{ id: "probe", type: CreateDataType(type) }],
  }).serializeSync();
  const serialized = fieldsSchema.parse(
    JSON.parse(JSON.stringify(built.options)),
  );
  return serialized.fields[0]?.component;
}

describe("a mockup form field written with a type and no component", () => {
  it("reaches the preview with its data type's input, as the Form factory serializes it (fails when the field reaches the form component with no component)", () => {
    const compiled = compile([
      {
        type: "Form",
        options: {
          fields: [
            { id: "name", type: "string" },
            { id: "email", type: "email" },
          ],
        },
      },
    ]);

    expect(compiled.issues).to.deep.equal([]);
    expect(
      compiledFields(compiled).map((field) => field.component),
    ).to.deep.equal([factoryComponent("string"), factoryComponent("email")]);
  });

  it("refuses an input written as a name, at the key holding it, and reads null as none (fails when the data type's input is drawn in its place with no issue)", () => {
    const field = (extra: JsonObject): Json => ({
      id: "note",
      label: "Note",
      type: "string",
      ...extra,
    });
    const compiled = compile([
      {
        type: "Form",
        options: {
          fields: [
            field({ component: "dms-input-textarea" }),
            field({ id: "b", inputComponent: "dms-input-textarea" }),
            field({ id: "c", component: null, inputComponent: null }),
          ],
        },
      },
    ]);

    expect(compiled.issues.map(({ path }) => path)).to.deep.equal([
      "/pages/0/tree/0/options/fields/0/component",
      "/pages/0/tree/0/options/fields/1/inputComponent",
    ]);
  });
});

describe("a mockup form field written with an input", () => {
  it("refuses an input that names no component, and draws the data type's in its place (fails when the field reaches the form with an object it draws no input from)", () => {
    const compiled = compile([
      {
        type: "Form",
        options: {
          fields: [
            { id: "a", type: "string", component: { name: "dms-input-text" } },
            { id: "b", type: "string", inputComponent: { options: {} } },
          ],
        },
      },
    ]);

    expect(compiled.issues.map(({ path }) => path)).to.deep.equal([
      "/pages/0/tree/0/options/fields/0/component",
      "/pages/0/tree/0/options/fields/1/inputComponent",
    ]);
    expect(
      compiledFields(compiled).map(({ component }) => component),
    ).to.deep.equal([factoryComponent("string"), factoryComponent("string")]);
  });

  it("gives the fields of a group and of a section their input too, and reports a section field at its pointer in the section (fails when only top-level fields are filled)", () => {
    const compiled = compile([
      {
        type: "Form",
        options: {
          fields: [
            {
              id: "who",
              label: "Who",
              fields: [{ id: "age", type: "number" }],
            },
          ],
          sections: [
            {
              id: "contact",
              label: "Contact",
              fields: [
                { id: "phone", type: "phone" },
                { id: "fax", type: "bogus" },
              ],
            },
          ],
        },
      },
    ]);
    const options = z
      .object({
        fields: z.tuple([
          z.object({ fields: z.tuple([jsonObjectSchema]) }),
          jsonObjectSchema,
        ]),
        sections: z.tuple([z.object({ fieldIds: z.array(z.string()) })]),
      })
      .parse(compiled.pages[0].tree[0].options);

    expect(options.fields[0].fields[0].component).to.deep.equal(
      factoryComponent("number"),
    );
    expect(options.fields[1]).to.deep.include({
      id: "phone",
      component: factoryComponent("phone"),
    });
    expect(options.sections[0].fieldIds).to.deep.equal(["phone"]);
    expect(compiled.issues.map((issue) => issue.path)).to.deep.equal([
      "/pages/0/tree/0/options/sections/0/fields/1/type",
    ]);
  });

  it("gives a ResourceForm's fields their input (fails when only the Form block is filled)", () => {
    const compiled = compile(
      [
        {
          type: "ResourceForm",
          options: {
            fetchUrl: "fixture:book",
            fields: [{ id: "title", type: "string" }],
          },
        },
      ],
      { book: { title: "Dune" } },
    );

    expect(compiledFields(compiled)[0].component).to.deep.equal(
      factoryComponent("string"),
    );
  });
});

describe("a mockup form reading a fixture", () => {
  const fetchUrlOf = (
    fixtures: Json,
    type = "ResourceForm",
  ): Json | undefined =>
    compile(
      [
        {
          type,
          options: {
            fetchUrl: "fixture:book",
            fields: [{ id: "title", type: "string" }],
          },
        },
      ],
      fixtures,
    ).pages[0].tree[0].options?.fetchUrl;

  it("reads the first row of a rows fixture, and a record fixture as it is, in a ResourceForm as in a Form (fails when either form is given the whole rows array)", () => {
    for (const type of ["ResourceForm", "Form"]) {
      expect(fetchUrlOf({ book: [{ title: "Dune" }] }, type)).to.equal(
        "/api/mockup/demo/pages/home/fixtures/book/first",
      );
      expect(fetchUrlOf({ book: { title: "Dune" } }, type)).to.equal(
        "/api/mockup/demo/pages/home/fixtures/book",
      );
    }
  });
});

describe("a mockup form field that writes its input or cannot get one", () => {
  it("keeps a component or an inputComponent the spec writes, and falls back to the type's on null as the factory does (fails when a written input is replaced, or a null one reaches the form component)", () => {
    const written = { componentName: "dms-input-textarea", options: {} };
    const compiled = compile([
      {
        type: "Form",
        options: {
          fields: [
            { id: "a", type: "string", component: written },
            { id: "b", type: "string", inputComponent: written },
            { id: "c", type: "string", component: null },
            { id: "d", type: "string", inputComponent: null },
          ],
        },
      },
    ]);

    expect(
      compiledFields(compiled).map((field) => field.component),
    ).to.deep.equal([
      written,
      written,
      factoryComponent("string"),
      factoryComponent("string"),
    ]);
  });

  it("reports a field it cannot give an input at its pointer, and leaves it out of the preview (fails when the form component gets a field with no component)", () => {
    const compiled = compile([
      {
        type: "Form",
        options: {
          fields: [
            { id: "x", type: "bogus" },
            { id: "y" },
            { id: "z", type: "string" },
          ],
        },
      },
    ]);

    expect(agentText(compiled.issues)).to.deep.equal([
      {
        path: "/pages/0/tree/0/options/fields/1/type",
        message:
          'a form field needs its type, a data type id such as "string", even beside its component',
      },
      {
        path: "/pages/0/tree/0/options/fields/0/type",
        message: `no data type is registered as "bogus"; the data types are ${registeredDataTypeIds().join(", ")}`,
      },
    ]);
    expect(compiledFields(compiled).map((field) => field.id)).to.deep.equal([
      "z",
    ]);
  });
});
