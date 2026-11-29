import { expect } from "chai";
import type { JsonObject } from "../../../mockup";
import { listRows, parseRowsQuery } from "../../../mockup/fixtures";

const ROWS: JsonObject[] = [
  { _id: "1", status: "cancelled" },
  { _id: "2", status: "draft" },
  { _id: "3" },
  { _id: "4", status: "sent" },
  { _id: "5", status: "draft" },
  { _id: "6", status: "archived" },
];

const ORDER = JSON.stringify(["draft", "sent", "cancelled"]);

function statuses(query: string): unknown[] {
  return listRows(ROWS, parseRowsQuery(new URLSearchParams(query))).results.map(
    (row) => row.status,
  );
}

describe("[unit] mockup fixture rows: group order", () => {
  it("lists the values of groupOrder in its order, then the others by the sort, then the rows with none (fails when groupOrder is ignored)", () => {
    expect(statuses(`sortKey=status&groupOrder=${ORDER}`)).to.deep.equal([
      "draft",
      "draft",
      "sent",
      "cancelled",
      "archived",
      undefined,
    ]);
  });

  it("reverses the listed groups on a descending sort and pages across them (fails when the direction or the page cut ignores the order)", () => {
    expect(
      statuses(`sortKey=status&sortDirection=desc&groupOrder=${ORDER}&limit=3`),
    ).to.deep.equal(["cancelled", "sent", "draft"]);
  });

  it("sorts on the stored value when groupOrder is missing or malformed (fails when a bad groupOrder breaks the list)", () => {
    const alphabetical = ["archived", "cancelled", "draft", "draft", "sent"];
    expect(statuses("sortKey=status").slice(0, 5)).to.deep.equal(alphabetical);
    expect(
      statuses("sortKey=status&groupOrder=nope").slice(0, 5),
    ).to.deep.equal(alphabetical);
  });
});
