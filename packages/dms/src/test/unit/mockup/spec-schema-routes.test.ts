import Ajv2020 from "ajv/dist/2020";
import { expect } from "chai";
import { z } from "zod";
import { type JsonObject, parseSpec } from "../../../mockup";
import { MOCKUP_SPEC_SCHEMA } from "../../helpers/mockup-spec-schema";

const PADDED_ROUTE = "/api/customers/{{ params.id }}/stats";
const PLAIN_ROUTE = "/orders";

const validate = new Ajv2020({ validateFormats: false }).compile(
  MOCKUP_SPEC_SCHEMA,
);

const nodesSchema = z.object({
  $defs: z.object({
    node: z.object({
      oneOf: z.array(
        z.object({
          properties: z.object({
            type: z.object({ const: z.string() }).optional(),
            options: z
              .object({
                properties: z.record(z.string(), z.unknown()).optional(),
              })
              .optional(),
          }),
        }),
      ),
    }),
  }),
});

function specWith(liveRoute: string, builtPath: string) {
  return {
    version: 1,
    pages: [
      {
        id: "orders",
        title: "Orders",
        liveRoutes: { stats: liveRoute },
        tree: [],
      },
    ],
    built: { at: "2026-11-14T10:00:00Z", pages: [{ path: builtPath }] },
  };
}

describe("mockup spec JSON Schema routes", () => {
  it("accepts plain routes in liveRoutes and built pages", () => {
    expect(validate(specWith(PLAIN_ROUTE, PLAIN_ROUTE))).to.equal(true);
  });

  it("accepts a live route whose token pads its key with spaces", () => {
    expect(validate(specWith(PADDED_ROUTE, PLAIN_ROUTE))).to.equal(true);
  });

  it("refuses a built page path that holds a space", () => {
    expect(validate(specWith(PLAIN_ROUTE, PADDED_ROUTE))).to.equal(false);
    expect(validate.errors?.map((error) => error.instancePath)).to.include(
      "/built/pages/0/path",
    );
  });

  it("accepts the catalog's modules and refuses an unknown or a repeated one in the shipped schema", () => {
    const withModules = (modules: string[]) => ({
      ...specWith(PLAIN_ROUTE, PLAIN_ROUTE),
      modules,
    });

    expect(validate(withModules(["mailing", "media"]))).to.equal(true);
    expect(validate(withModules(["billing"]))).to.equal(false);
    expect(validate(withModules(["media", "media"]))).to.equal(false);
  });
});

describe("mockup spec JSON Schema nodes", () => {
  const KPI = { type: "KpiCard", options: { title: "Sales" } };
  const TABLE = {
    type: "TableView",
    options: {
      caption: "Orders",
      fetchUrl: "fixture:rows",
      fetchRowUrl: "fixture:rows",
      columns: { name: { type: "string", isVisible: true, size: 120 } },
    },
  };
  const withNode = (node: JsonObject) => ({
    version: 1,
    pages: [{ id: "home", title: "Home", tree: [node] }],
  });
  const verdicts = (nodes: JsonObject[]) =>
    nodes.map((node) => validate(withNode(node)));

  it("accepts a node with every key a node has, and each key a table and its columns take (fails when a closed node lacks one)", () => {
    const nodes: JsonObject[] = [
      { ...KPI, componentName: "dms-kpi-card", id: "a", slot: "b", colSpan: 2 },
      { type: "sketch", componentName: "dms-sketch", options: { html: "x" } },
      { componentName: "dms-kpi-card", options: { title: "Sales" }, id: "a" },
      { type: "GridRow", children: [KPI] },
      TABLE,
    ];

    expect(verdicts(nodes)).to.deep.equal(nodes.map(() => true));
    expect(
      nodes.map((node) => parseSpec(JSON.stringify(withNode(node))).ok),
    ).to.deep.equal(nodes.map(() => true));
  });

  it("refuses a key no node has, a block without the options it needs, and a misspelt key of a table or a column, as the compiler does (fails when an editor calls such a spec valid)", () => {
    const { options } = TABLE;
    const nodes: JsonObject[] = [
      { ...KPI, title: "Sales" },
      { type: "sketch", options: { html: "x" }, html: "x" },
      { componentName: "dms-kpi-card", props: {} },
      { type: "KpiCard" },
      { type: "Composition" },
      { ...TABLE, options: { ...options, colums: {} } },
      {
        ...TABLE,
        options: {
          ...options,
          columns: { name: { type: "string", label: "Name" } },
        },
      },
    ];

    expect(verdicts(nodes)).to.deep.equal(nodes.map(() => false));
  });

  it("describes a ResourceForm by its mode and not by the submitUrl a mockup refuses, and a Matrix by its tabs (fails when the schema offers an option the compiler refuses, or hides one it takes)", () => {
    const { oneOf } = nodesSchema.parse(MOCKUP_SPEC_SCHEMA).$defs.node;
    const optionsOf = (type: string) =>
      Object.keys(
        oneOf.find(({ properties }) => properties.type?.const === type)
          ?.properties.options?.properties ?? {},
      );

    expect(optionsOf("ResourceForm")).to.include("mode");
    expect(optionsOf("ResourceForm")).to.not.include("submitUrl");
    expect(optionsOf("Matrix")).to.include("tabs");
  });
});
