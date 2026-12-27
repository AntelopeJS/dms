import { expect } from "chai";
import { z } from "zod";
import { defineTool, textResult } from "../../../mcp/tool";

interface TreeNode {
  type: string;
  children?: TreeNode[];
  config?: Record<string, string>;
}

const TreeNodeSchema: z.ZodType<TreeNode> = z.lazy(() =>
  z.object({
    type: z.string(),
    children: z.array(TreeNodeSchema).optional(),
    config: z.record(z.string(), z.string()).optional(),
  }),
);

const RefSchema = z.object({ $ref: z.string() });

/** A tree's input schema: its root a `$ref` to a definition whose children refer back to it. */
const RecursiveInputSchema = z.object({
  properties: z.object({ root: RefSchema }),
  definitions: z.record(
    z.string(),
    z.object({
      properties: z.object({ children: z.object({ items: RefSchema }) }),
    }),
  ),
});

describe("[unit] mcp tool schemas", () => {
  const { warn, error } = console;
  const written: unknown[][] = [];

  beforeEach(() => {
    written.length = 0;
    console.warn = (...args: unknown[]) => {
      written.push(args);
    };
    console.error = (...args: unknown[]) => {
      written.push(args);
    };
  });

  afterEach(() => {
    console.warn = warn;
    console.error = error;
  });

  it("builds the schema of a recursive input without writing to the console, and keeps the recursion as a ref", () => {
    const tool = defineTool({
      name: "tree",
      title: "Tree",
      description: "Takes a tree.",
      effect: "read",
      input: z.object({ root: TreeNodeSchema }),
      run: async () => textResult("ok"),
    });
    expect(written).to.deep.equal([]);
    const { properties, definitions } = RecursiveInputSchema.parse(
      tool.inputSchema,
    );
    const node =
      definitions[properties.root.$ref.replace("#/definitions/", "")];
    expect(node?.properties.children.items.$ref).to.equal(properties.root.$ref);
  });

  it("refuses an argument the tool does not name, as its schema says, rather than answer without it (fails when the unknown key is dropped)", async () => {
    const tool = defineTool({
      name: "greet",
      title: "Greet",
      description: "Greets.",
      effect: "read",
      input: z.object({ name: z.string() }),
      run: async ({ name }) => textResult(name),
    });
    expect(tool.inputSchema.additionalProperties).to.equal(false);
    const refused = await tool.call({ name: "Ada", title: "Countess" });
    expect(refused.isError).to.equal(true);
    expect(refused.content[0]?.text).to.include('"title"');
    expect(await tool.call({ name: "Ada" })).to.deep.equal(textResult("Ada"));
  });

  it("publishes an instant by its `date-time` format alone and still refuses a malformed one (fails on a schema that repeats zod's date pattern beside the format, on one that drops every field's pattern, or on a call that trusts the published schema)", async () => {
    const tool = defineTool({
      name: "since",
      title: "Since",
      description: "Takes an instant and a name.",
      effect: "read",
      input: z.object({
        at: z.iso.datetime({ offset: true }).optional(),
        name: z
          .string()
          .regex(/^[a-z]+$/)
          .optional(),
      }),
      run: async () => textResult("ran"),
    });
    expect(tool.inputSchema.properties).to.deep.equal({
      at: { type: "string", format: "date-time" },
      name: { type: "string", pattern: "^[a-z]+$" },
    });
    const accepted = await tool.call({ at: "2026-01-31T00:00:00+02:00" });
    expect(accepted).to.deep.equal(textResult("ran"));
    for (const at of [
      "2026-01-31T00:00:00",
      "2026-01-31T00:00Z",
      "2026-02-30T00:00:00Z",
      "2026-01-31",
    ]) {
      const { isError } = await tool.call({ at });
      expect(isError, at).to.equal(true);
    }
  });
});
