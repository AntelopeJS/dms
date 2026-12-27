import { expect } from "chai";
import { z } from "zod";
import { compileSpec, type JsonObject } from "../../../mockup";
import { DEMO, parsed, spec, table } from "../../helpers/mockup-issues";

const tableSchema = z.object({
  columns: z.array(
    z.object({
      id: z.string(),
      type: z.object({
        inputComponent: z.object({
          options: z.record(z.string(), z.unknown()),
        }),
      }),
    }),
  ),
});

/** What the input of the only column of a table is given. */
function inputOf(column: JsonObject) {
  const { issues, pages } = compileSpec(
    DEMO,
    parsed(spec([table({ columns: { value: column } })])),
  );
  expect(issues).to.deep.equal([]);
  const read = tableSchema.parse(pages[0]?.tree[0]?.options);
  return read.columns[0]?.type.inputComponent.options;
}

describe("[unit] mockup tables: a display over a column's typeOptions", () => {
  const price = {
    type: "price",
    typeOptions: { currency: "USD", unit: "major" },
  };

  it("keeps the currency and the unit a price column writes under a price display, whose own keys win (fails when an amount in dollars is read as cents)", () => {
    expect(inputOf({ ...price, display: { kind: "price" } })).to.include({
      currency: "USD",
      unit: "major",
    });
    expect(
      inputOf({ ...price, display: { kind: "price", currency: "EUR" } }),
    ).to.include({ currency: "EUR", unit: "major" });
    expect(
      inputOf({ ...price, display: { kind: "price", unit: "minor" } }),
    ).to.include({ currency: "USD", unit: "minor" });
  });

  it("keeps a select of several values under a badge display (fails when multiple is dropped)", () => {
    expect(
      inputOf({
        type: "select",
        typeOptions: { multiple: true },
        display: {
          kind: "badge",
          items: [{ value: "a", label: "A", tone: "info" }],
        },
      }),
    ).to.include({ multiple: true });
  });
});
