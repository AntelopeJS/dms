import type { JsonValue } from "@antelopejs/interface-dms/json";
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

  it("fills a token written with spaces or naming a dashed field, as the dashboard does (fails when the token is sent as it is written)", () => {
    expect(
      fillRowTokens(
        "/api/orders/{{ row._id }}/{{row.ref-code}}",
        { _id: "o1", "ref-code": "r2" },
        "o1",
      ),
    ).to.equal("/api/orders/o1/r2");
  });

  it("fills a relation with the id of the related row, and a multiple one with its ids (fails when the request leaves without them)", () => {
    const fill = (customer: JsonValue) =>
      fillRowTokens("/api/orders?customer={{row.customer}}", { customer }, "1");

    expect(fill({ _id: "c1", name: "Ada" })).to.equal(
      "/api/orders?customer=c1",
    );
    expect(fill([{ _id: "c1" }, { id: 2 }])).to.equal(
      "/api/orders?customer=c1%2C2",
    );
  });
});
