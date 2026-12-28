import { expect } from "chai";
import { z } from "zod";
import { compileSpec, mockupNameSchema, parseSpec } from "../../../mockup";

const DEMO = mockupNameSchema.parse("demo");

const tabsSchema = z.object({ tabs: z.array(z.object({ id: z.string() })) });

describe("[unit] the tabs a mockup table reads from a badge column", () => {
  it("gives each value a tab id of its own, when an id made unique is one a value already has (fails when the suffix is not checked against the ids taken)", () => {
    const values = ["level 2", "Level", "level"];
    const read = parseSpec(
      JSON.stringify({
        version: 1,
        pages: [
          {
            id: "home",
            title: "Home",
            fixtures: { orders: [{ _id: "o1", status: "Level" }] },
            tree: [
              {
                type: "TableView",
                options: {
                  caption: "Orders",
                  fetchUrl: "fixture:orders",
                  tabsFrom: { column: "status" },
                  columns: {
                    status: {
                      type: "string",
                      filterable: true,
                      display: {
                        kind: "badge",
                        items: values.map((value) => ({
                          value,
                          label: value,
                          tone: "info",
                        })),
                      },
                    },
                  },
                },
              },
            ],
          },
        ],
      }),
    );
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    const compiled = compileSpec(DEMO, read.spec);
    const { tabs } = tabsSchema.parse(compiled.pages[0].tree[0].options);

    expect(compiled.issues).to.deep.equal([]);
    expect(tabs).to.have.length(values.length);
    expect(new Set(tabs.map(({ id }) => id)).size).to.equal(values.length);
  });
});
