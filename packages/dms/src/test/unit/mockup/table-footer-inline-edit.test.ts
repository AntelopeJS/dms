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

const ORDERS = [
  { _id: "o1", customer: "Acme", total: 120, status: "paid" },
  { _id: "o2", customer: "Corvid", total: 80, status: "late" },
];

const COLUMNS = {
  customer: { type: "string" },
  total: { type: "number" },
  status: {
    type: "select",
    display: {
      kind: "badge",
      items: [
        { value: "paid", label: "Paid", tone: "success" },
        { value: "late", label: "Late", tone: "error" },
      ],
    },
  },
};

function compile(options: JsonObject): CompiledSpec {
  const spec: Json = {
    version: 1,
    pages: [
      {
        id: "home",
        title: "Home",
        description: "Orders",
        fixtures: { orders: ORDERS },
        tree: [
          {
            type: "TableView",
            options: {
              caption: "Orders",
              fetchUrl: "fixture:orders",
              columns: COLUMNS,
              ...options,
            },
          },
        ],
      },
    ],
  };
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

const tableOptionsSchema = z.object({
  inlineEdit: z.unknown().optional(),
  footer: z.record(z.string(), z.unknown()).optional(),
});

function tableOf(compiled: CompiledSpec) {
  return tableOptionsSchema.parse(compiled.pages[0]?.tree[0]?.options);
}

describe("[unit] mockup tables: inline edit and footer", () => {
  it("accepts inlineEdit and serializes it as the real table does (fails when the mockup refuses it as an unknown key)", () => {
    const compiled = compile({ inlineEdit: { inputs: "always" } });

    expect(compiled.issues).to.deep.equal([]);
    expect(tableOf(compiled).inlineEdit).to.deep.equal({ inputs: "always" });
  });

  it("keeps footer.summary under an id the preview frame answers, and footer.legend, with no warning (fails when the footer schema strips both)", () => {
    const compiled = compile({
      footer: {
        countLabel: "{count} orders",
        legend: "status",
        summary: [
          { label: "Revenue", op: "sum", field: "total" },
          { label: "Orders", op: "count" },
        ],
      },
    });

    expect(compiled.issues).to.deep.equal([]);
    expect(compiled.warnings.map(({ path }) => path)).to.not.include.members([
      "/pages/0/tree/0/options/footer/summary",
      "/pages/0/tree/0/options/footer/legend",
    ]);
    expect(tableOf(compiled).footer).to.deep.equal({
      countLabel: "{count} orders",
      legend: "status",
      summary: [
        { label: "Revenue", op: "sum", field: "total", id: "sum:total" },
        { label: "Orders", op: "count", id: "count" },
      ],
    });
  });

  it("refuses a legend that is no select column and a sum with no column", () => {
    const compiled = compile({
      footer: {
        legend: "customer",
        summary: [
          { label: "Total", op: "sum" },
          { label: "Tax", op: "sum", field: "tax" },
        ],
      },
    });

    expect(compiled.issues.map(({ path }) => path)).to.have.members([
      "/pages/0/tree/0/options/footer/legend",
      "/pages/0/tree/0/options/footer/summary/0/field",
      "/pages/0/tree/0/options/footer/summary/1/field",
    ]);
  });
});
