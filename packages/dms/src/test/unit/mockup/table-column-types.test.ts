import { expect } from "chai";
import { z } from "zod";
import {
  type CompiledSpec,
  compileSpec,
  type Json,
  type JsonObject,
} from "../../../mockup";
import { DEMO, parsed } from "../../helpers/mockup-issues";

const ROWS = [
  {
    _id: "c1",
    name: "Acme",
    registration: "0123456749",
    owner: { name: "Ada" },
    parent: "p1",
    tags: [{ sku: "A-1", quantity: 2 }],
    script: '{ "a": 1 }',
  },
];

const PEOPLE = [{ id: "u1", name: "Ada" }];

const CATEGORIES = [
  { id: "p1", name: "Root", parent: null },
  { id: "p2", name: "Leaf", parent: "p1" },
];

function compile(columns: JsonObject): CompiledSpec {
  const spec: Json = {
    version: 1,
    pages: [
      {
        id: "home",
        title: "Home",
        description: "Companies",
        fixtures: { companies: ROWS, people: PEOPLE, categories: CATEGORIES },
        tree: [
          {
            type: "TableView",
            options: {
              caption: "Companies",
              fetchUrl: "fixture:companies",
              columns,
            },
          },
        ],
      },
    ],
  };
  return compileSpec(DEMO, parsed(spec));
}

const columnsSchema = z.object({
  columns: z.array(
    z.object({
      id: z.string(),
      type: z.object({
        id: z.string(),
        inputComponent: z.object({
          options: z.object({ language: z.string().optional() }),
        }),
      }),
    }),
  ),
});

function columnsOf(compiled: CompiledSpec) {
  return columnsSchema.parse(compiled.pages[0]?.tree[0]?.options).columns;
}

function typesOf(compiled: CompiledSpec): Map<string, string> {
  return new Map(
    columnsOf(compiled).map((column) => [column.id, column.type.id]),
  );
}

function languageOf(compiled: CompiledSpec, id: string): string | undefined {
  return columnsOf(compiled).find((column) => column.id === id)?.type
    .inputComponent.options.language;
}

function messagesOf(compiled: CompiledSpec): string[] {
  return compiled.issues.map(({ path, message }) => `${path}: ${message}`);
}

describe("[unit] mockup table column types", () => {
  it("draws a code column and an array column with the options their type takes (fails when the type throws on its missing options and the whole table is refused)", () => {
    const compiled = compile({
      name: { type: "string" },
      script: { type: "code", typeOptions: { language: "json" } },
      tags: {
        type: "array",
        typeOptions: {
          of: { sku: "string", quantity: { type: "number", label: "Qty" } },
        },
      },
    });

    expect(compiled.issues).to.deep.equal([]);
    expect([...typesOf(compiled)]).to.deep.equal([
      ["name", "string"],
      ["script", "code"],
      ["tags", "array"],
    ]);
    expect(languageOf(compiled, "script")).to.equal("json");
  });

  it("reads a code column with no typeOptions as text", () => {
    const compiled = compile({ script: { type: "code" } });

    expect(compiled.issues).to.deep.equal([]);
    expect(typesOf(compiled).get("script")).to.equal("code");
    expect(languageOf(compiled, "script")).to.equal("text");
  });

  it("builds a relation and a cascader relation from the fixture they pick their rows from (fails when they are refused as unregistered)", () => {
    const compiled = compile({
      owner: {
        type: "relation",
        typeOptions: { rows: "fixture:people", keyMapping: { label: "name" } },
      },
      parent: {
        type: "cascader_relation",
        typeOptions: {
          rows: "fixture:categories",
          keyMapping: { label: "name", value: "id", parent: "parent" },
        },
      },
    });

    expect(compiled.issues).to.deep.equal([]);
    expect([...typesOf(compiled)]).to.deep.equal([
      ["owner", "relation"],
      ["parent", "cascader_relation"],
    ]);
  });

  it("builds a company number column with its country (fails when the type is refused for the country it was never given)", () => {
    const compiled = compile({
      registration: { type: "company_number", typeOptions: { country: "BE" } },
    });

    expect(compiled.issues).to.deep.equal([]);
    expect(typesOf(compiled).get("registration")).to.equal("company_number");
  });

  it("says what a type still lacks instead of that no data type is registered (fails when the type's own error is swallowed)", () => {
    const messages = messagesOf(
      compile({
        registration: { type: "company_number" },
        owner: { type: "relation" },
        tags: { type: "array" },
        gone: { type: "nonsense" },
      }),
    );

    expect(messages).to.have.length(4);
    expect(messages[0]).to.contain("registration/type");
    expect(messages[0]).to.contain('"BE" or "FR"');
    expect(messages[1]).to.contain("typeOptions.rows");
    expect(messages[2]).to.contain("typeOptions.of");
    expect(messages[3]).to.contain('no data type is registered as "nonsense"');
    expect(messages.slice(0, 3).join(" ")).to.not.contain(
      "no data type is registered",
    );
  });

  it("refuses a relation whose fixture the page lacks", () => {
    const issues = messagesOf(
      compile({
        owner: { type: "relation", typeOptions: { rows: "fixture:nobody" } },
      }),
    );

    expect(issues.join(" ")).to.contain("nobody");
  });
});
