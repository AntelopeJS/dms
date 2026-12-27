import {
  type CompiledSpec,
  compileSpec,
  type Json,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import { expect } from "chai";
import { agentText } from "../../helpers/mockup";

const DEMO = mockupNameSchema.parse("demo");

function compile(spec: Json): CompiledSpec {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

function onePage(tree: Json[], fixtures: Json): Json {
  return { version: 1, pages: [{ id: "home", title: "Home", fixtures, tree }] };
}

describe("[unit] mockup blocks built from a fixture: children", () => {
  it("reports a child of a table, a grid or a resource form, which draw none (fails when a block built from a fixture swallows its children)", () => {
    const fetchUrl = "fixture:rows";
    const columns = { name: { type: "string" } };
    const children = [{ type: "KpiCard", options: { title: "Lost" } }];
    const { issues } = compile(
      onePage(
        [
          {
            type: "TableView",
            options: { caption: "Rows", fetchUrl, columns },
            children,
          },
          { type: "Matrix", options: { fetchUrl, columns }, children },
          {
            type: "ResourceForm",
            options: {
              fetchUrl,
              fields: [{ id: "name", label: "Name", type: "string" }],
            },
            children,
          },
        ],
        { rows: [{ _id: "a", name: "Ada" }] },
      ),
    );

    expect(agentText(issues)).to.deep.equal([
      {
        path: "/pages/0/tree/0/children/0",
        message: "TableView takes no children",
      },
      {
        path: "/pages/0/tree/1/children/0",
        message: "Matrix takes no children",
      },
      {
        path: "/pages/0/tree/2/children/0",
        message: "ResourceForm takes no children",
      },
    ]);
  });
});
