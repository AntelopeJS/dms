import { expect } from "chai";
import { analyzePages } from "../../../mcp/mockup-verify";
import { compileSpec, mockupNameSchema, parseSpec } from "../../../mockup";
import { mockupTool, NAME, run, useWorkspace } from "../../helpers/mockup-mcp";
import {
  liveBlock,
  livePages,
  registeredPage,
} from "../../helpers/mockup-modules";

describe("[unit] mockup_verify pages that extend one target", () => {
  useWorkspace();

  const MEMBERS = "settings.workspace.members";
  const MERGED = {
    version: 1,
    pages: [
      { id: "members", title: "Members", extends: MEMBERS, tree: [] },
      {
        id: "banner",
        title: "Banner",
        extends: MEMBERS,
        tree: [
          { type: "sketch", options: { html: "<script>alert(1)</script>" } },
        ],
      },
    ],
  };

  it("verifies them once, as the page the Studio draws, with its real blocks and the sketches of each (fails a run that opens the merged page, for which the Studio shows another)", () => {
    const read = parseSpec(JSON.stringify(MERGED));
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    const live = livePages(
      registeredPage(MEMBERS, [liveBlock("table")], { title: "Members" }),
    );
    const pages = analyzePages(
      read.spec,
      compileSpec(mockupNameSchema.parse(NAME), read.spec, { live }),
    );

    expect(pages.map(({ id }) => id)).to.deep.equal(["members"]);
    expect(pages[0]?.drawsLiveBlocks).to.equal(true);
    expect(pages[0]?.refusedSketches.map(({ path }) => path)).to.deep.equal([
      "/pages/1/tree/0",
    ]);
  });

  it("refuses a page merged into another that extends the same target, naming the page to ask for (fails a run that reports what the Studio shows in its place)", async () => {
    const extension = { extends: "settings.workspace.members", tree: [] };
    await run(mockupTool("mockup_write_spec"), {
      mockup: NAME,
      spec: {
        version: 1,
        pages: [
          { id: "home", title: "Home", tree: [] },
          { id: "members", title: "Members", ...extension },
          { id: "banner", title: "Banner", ...extension },
        ],
      },
    });

    const { text, isError } = await run(mockupTool("mockup_verify"), {
      name: NAME,
      page: "banner",
    });

    expect(isError).to.equal(true);
    expect(text).to.include('ask for "members"');
  });
});
