import Ajv2020 from "ajv/dist/2020";
import { expect } from "chai";
import { parseSpec } from "../../../mockup";
import { MOCKUP_SPEC_SCHEMA } from "../../helpers/mockup-spec-schema";

const validate = new Ajv2020({ validateFormats: false }).compile(
  MOCKUP_SPEC_SCHEMA,
);

function specText(design: string): string {
  return JSON.stringify({ version: 1, design, pages: [] });
}

describe("mockup spec design field", () => {
  it("parses a design system name, so a spec that names one is not refused as an unknown key", () => {
    expect(parseSpec(specText("shop")).ok).to.equal(true);
  });

  it("reports a path-shaped design at /design, so a name cannot leave design-systems/", () => {
    const read = parseSpec(specText("../x"));
    expect(read.ok).to.equal(false);
    expect(read.ok ? [] : read.issues.map((issue) => issue.path)).to.include(
      "/design",
    );
  });

  it("accepts a design system name in the shipped JSON schema", () => {
    expect(validate(JSON.parse(specText("shop")))).to.equal(true);
  });

  it("refuses a path-shaped design in the shipped JSON schema", () => {
    expect(validate(JSON.parse(specText("../x")))).to.equal(false);
    expect(validate.errors?.map((error) => error.instancePath)).to.include(
      "/design",
    );
  });
});
