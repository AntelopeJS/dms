import { z } from "zod";
import { RegisterBlockType } from "@antelopejs/interface-dms/base/block-types";
import { expect } from "chai";
import type { JsonObject } from "../../../mockup";
import { WARNING_HINT_MAX, WARNING_TITLE_MAX } from "../../../mockup";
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
        limits: z.record(z.string(), z.number()).optional(),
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

  it("says a required option the spec leaves out is missing, not invalid (fails when absence is not read)", () => {
    const found = compiled(
      spec([{ type: "MockupOptionProbe", options: { count: 4, mode: "a" } }]),
    ).find((issue) => issue.path.endsWith("/label"));
    expect(found?.title).to.equal('"label" is missing');
    expect(found?.title.length).to.be.at.most(WARNING_TITLE_MAX);
    expect(found?.hint.length).to.be.at.most(WARNING_HINT_MAX);
  });

  it("says a required option of listed values the spec leaves out is missing (fails when only the wrong kind of value is read as absent)", () => {
    const found = compiled(
      spec([{ type: "MockupOptionProbe", options: { count: 4, label: "x" } }]),
    ).find((issue) => issue.path.endsWith("/mode"));
    expect(found?.title).to.equal('"mode" is missing');
  });

  it("says a written value whose key holds a slash or a tilde is the wrong kind, not missing (fails when the pointer's escapes are not decoded, or `~01` is decoded to a slash)", () => {
    for (const key of ["a/b", "a~b", "a~1b"]) {
      expect(issueFor({ limits: { [key]: "x" } })?.title, key).to.equal(
        `Wrong kind of value for "${key}"`,
      );
    }
  });

  it("says a block option no child supplies is missing (fails when absence is not read)", () => {
    const found = compiled(
      spec([{ type: "ChartCard", options: { title: "x" } }]),
    ).find((issue) => issue.path.endsWith("/chart"));
    expect(found?.title).to.equal('"chart" is missing');
  });
});
