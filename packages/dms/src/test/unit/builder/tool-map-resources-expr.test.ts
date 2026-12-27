import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { mockupTool, run } from "../../helpers/mockup-mcp";
import {
  connectDatabase,
  mappingOfOrders,
  moduleCode,
} from "./helpers/mapped-orders";
import { OP_TIMEOUT } from "./mapped-database";

/** Maps `erp.orders` with a badge beside `status`, shown on the rows whose currency equals `equals`. */
function mapWithBadge(equals: JsonValue) {
  return run(
    mockupTool("builder_map_resources"),
    mappingOfOrders({
      type: "identity",
      options: { badges: [{ field: "currency", label: "Euro", equals }] },
    }),
  );
}

describe("[unit] builder_map_resources with a raw expression", function () {
  this.timeout(OP_TIMEOUT);

  connectDatabase();

  it("refuses an $expr nested in a cell display's options and writes nothing, and writes the same display with a plain value (fails when the tool writes the expression as code)", async () => {
    const before = moduleCode();
    const refused = await mapWithBadge({ $expr: '["E", "UR"].join("")' });
    expect(refused.isError, refused.text).to.equal(true);
    expect(refused.text).to.include('"code":"unsupported"');
    expect(refused.text).to.include("$expr");
    expect(moduleCode()).to.equal(before);

    const written = await mapWithBadge("EUR");
    expect(written.isError, written.text).to.equal(false);
    expect(moduleCode()).to.include('equals: "EUR"');
  });
});
