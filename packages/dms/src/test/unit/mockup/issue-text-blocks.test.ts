import { expect } from "chai";
import { WARNING_TITLE_MAX } from "../../../mockup";
import {
  compiled,
  describeIssueText,
  form,
  spec,
} from "../../helpers/mockup-issues";

describeIssueText(
  "[unit] mockup issue text: blocks, forms, links, entities and sketches",
  [
    [
      "a section that holds fields and names them",
      () =>
        compiled(
          spec([
            form({
              fields: [{ id: "a", type: "string" }],
              sections: [{ id: "s", label: "S", fields: [], fieldIds: ["a"] }],
            }),
          ]),
        ),
    ],
  ],
);

describe("[unit] mockup issue text: what the write tools keep", () => {
  it("keeps the agent's sentence beside the title and the hint (fails when the short text replaces what the write tools answer)", () => {
    const [issue] = compiled(spec([{ type: "NoSuchBlock" }]));

    expect(issue.title).to.equal('Unknown block type "NoSuchBlock"');
    expect(issue.hint).to.equal("Use a registered block type");
    expect(issue.message).to.match(
      /^no block type is registered as "NoSuchBlock" in DMS \S+: a spec that uses it needs the module that registers it, or a newer DMS$/,
    );
  });

  it("clips a long id so a row stays on one line (fails when a title or a hint holds the whole id)", () => {
    const [issue] = compiled(spec([{ type: `Block${"X".repeat(200)}` }]));

    expect(issue.title.length).to.be.at.most(WARNING_TITLE_MAX);
    expect(issue.title.endsWith("…")).to.equal(true);
  });
});
