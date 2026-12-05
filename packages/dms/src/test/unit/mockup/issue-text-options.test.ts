import { z } from "zod";
import { RegisterBlockType } from "@antelopejs/interface-dms/base/block-types";
import { expect } from "chai";
import type { JsonObject } from "../../../mockup/model";
import { compiled, spec } from "../../helpers/mockup-issues";

describe("[unit] mockup issue text: an option the block's schema refuses", () => {
  before(() => {
    RegisterBlockType({
      type: "MockupOptionProbe",
      componentName: "mockup-option-probe",
      meta: { name: "Probe" },
      schema: z.object({
        count: z.number().min(3).max(5),
        mode: z.enum(["a", "b"]),
        label: z.string(),
      }),
    });
  });

  const issueFor = (options: JsonObject) =>
    compiled(
      spec([
        {
          type: "MockupOptionProbe",
          options: { count: 4, mode: "a", label: "x", ...options },
        },
      ]),
    ).find((issue) => issue.path.endsWith("/options") === false);

  it("says a number under its minimum is too small (fails when the zod code is dropped)", () => {
    const found = issueFor({ count: 1 });
    expect(found?.title).to.equal('"count" is too small');
  });

  it("says a number over its maximum is too large (fails when the zod code is dropped)", () => {
    expect(issueFor({ count: 9 })?.title).to.equal('"count" is too large');
  });

  it("says a value outside the allowed ones is not allowed (fails when the zod code is dropped)", () => {
    expect(issueFor({ mode: "z" })?.title).to.equal(
      '"mode" is not an allowed value',
    );
  });

  it("says a value of the wrong kind is the wrong kind (fails when the zod code is dropped)", () => {
    expect(issueFor({ label: 5 })?.title).to.equal(
      'Wrong kind of value for "label"',
    );
  });
});
