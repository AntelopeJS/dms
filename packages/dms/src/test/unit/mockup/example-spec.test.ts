import { expect } from "chai";
import { parseSpec, readExampleSpec } from "../../../mockup";
import { shippedExampleSpec } from "../../helpers/mockup";

describe("[unit] mockup shipped example spec", () => {
  it("ships data/mockup-example/spec.json and reads it as a valid spec (fails when the package omits the example file or it no longer parses)", async () => {
    const spec = await readExampleSpec();

    expect(spec).to.deep.equal(shippedExampleSpec());
    expect(parseSpec(JSON.stringify(spec)).ok).to.equal(true);
  });
});
