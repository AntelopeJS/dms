import {
  type CompiledSpec,
  compileSpec,
  type Json,
  type JsonObject,
} from "../../../mockup";
import { expect } from "chai";
import { agentText } from "../../helpers/mockup";
import { DEMO, parsed, spec } from "../../helpers/mockup-issues";

const compile = (input: Json): CompiledSpec => compileSpec(DEMO, parsed(input));

const onePage = (tree: Json[], fixtures: JsonObject): JsonObject =>
  spec(tree, fixtures);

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
