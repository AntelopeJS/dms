import { expect } from "chai";
import { fillRowTokens } from "../../../mcp/actions";

const ACTION = "/api/orders/{{row.slug}}/remind?note={{row.note}}";
const ORIGIN = "https://dms.invalid";

function pathOf(row: Parameters<typeof fillRowTokens>[1]): string {
  return new URL(fillRowTokens(ACTION, row, "row-1"), ORIGIN).pathname;
}

describe("[unit] the address of a custom action an agent proposes on a row", () => {
  it("refuses a row whose value moves the request to another route than the action's (fails when a filled dot segment is sent)", () => {
    for (const slug of ["..", "."]) {
      expect(() => pathOf({ slug }), slug).to.throw("bad_row_value");
    }
    expect(() =>
      fillRowTokens(
        "/api/orders/{{row.a}}{{row.b}}/remind",
        { a: ".", b: "." },
        "row-1",
      ),
    ).to.throw("bad_row_value");
    expect(() => fillRowTokens("/api/orders/{{row.id}}", {}, "..")).to.throw(
      "bad_row_value",
    );
  });

  it("keeps the action's route for a value that only holds dots or slashes, and for dots in the query (fails when every dot is refused)", () => {
    expect(pathOf({ slug: "v1..2", note: ".." })).to.equal(
      "/api/orders/v1..2/remind",
    );
    expect(pathOf({ slug: "../x" })).to.equal("/api/orders/..%2Fx/remind");
  });
});
