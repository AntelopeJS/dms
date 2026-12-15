import { expect } from "chai";
import { z } from "zod";
import {
  type CompiledSpec,
  compileSpec,
  type Json,
  type JsonObject,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";

const DEMO = mockupNameSchema.parse("demo");

const FIELDS = [
  { id: "name", label: "Name", type: "string" },
  { id: "email", label: "Email", type: "string" },
];

function compile(form: JsonObject, fixtures: Json): CompiledSpec {
  const spec: Json = {
    version: 1,
    pages: [
      {
        id: "home",
        title: "Home",
        description: "A form",
        fixtures,
        tree: [{ type: "ResourceForm", options: { fields: FIELDS, ...form } }],
      },
    ],
  };
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

const formSchema = z.object({
  fetchUrl: z.string().optional(),
  submitUrl: z.string().optional(),
  kind: z.string().optional(),
});

function formOf(compiled: CompiledSpec) {
  return formSchema.parse(compiled.pages[0]?.tree[0]?.options);
}

const RECORD = { name: "Camille", email: "camille@example.com" };

describe("[unit] mockup ResourceForm in mode new", () => {
  it("creates a row: it reads no record and saves to the rows route of its fixture (fails when new draws like edit, prefilled and with nowhere to save)", () => {
    const compiled = compile(
      { mode: "new", fetchUrl: "fixture:record" },
      { record: RECORD },
    );

    expect(compiled.issues).to.deep.equal([]);
    expect(formOf(compiled)).to.deep.equal({
      kind: "create",
      submitUrl: "/api/mockup/demo/pages/home/fixtures/record/rows",
    });
  });

  it("still reads its record in mode edit and view, and saves nowhere", () => {
    for (const mode of ["edit", "view"]) {
      const compiled = compile(
        { mode, fetchUrl: "fixture:record" },
        { record: RECORD },
      );

      expect(compiled.issues).to.deep.equal([]);
      const form = formOf(compiled);
      expect(form.fetchUrl).to.be.a("string");
      expect(form.submitUrl).to.equal(undefined);
      expect(form.kind).to.equal(undefined);
    }
  });

  it("refuses a new form whose fixture the page lacks", () => {
    const compiled = compile({ mode: "new", fetchUrl: "fixture:nope" }, {});

    expect(compiled.issues.map(({ path }) => path)).to.deep.equal([
      "/pages/0/tree/0/options/fetchUrl",
    ]);
  });
});
