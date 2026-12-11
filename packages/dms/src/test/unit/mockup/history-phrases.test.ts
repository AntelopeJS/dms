import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import {
  historyDirectory,
  listVersions,
  readVersion,
  readVersions,
  recordVersion,
  summarizeChange,
} from "../../../mockup";
import {
  at,
  DESK,
  page,
  specOf,
  useProject,
} from "../../helpers/mockup-history";

describe("[unit] mockup history: summaries", () => {
  it("says how many pages the first version was created with", () => {
    expect(summarizeChange(undefined, specOf(page("a", "A")))).to.deep.equal({
      summary: "Created with 1 page",
      phrases: [{ kind: "created", values: { count: 1 } }],
    });
    expect(
      summarizeChange(undefined, specOf(page("a", "A"), page("b", "B"))),
    ).to.deep.equal({
      summary: "Created with 2 pages",
      phrases: [{ kind: "created", values: { count: 2 } }],
    });
  });

  it("names the pages added, changed and removed, one phrase for each", () => {
    const before = specOf(
      page("overview", "Overview"),
      page("coupons", "Coupons"),
    );
    const after = specOf(
      page("overview", "Overview", "Sales"),
      page("orders", "Orders"),
      page("customers", "Customers"),
    );

    expect(summarizeChange(before, after)).to.deep.equal({
      summary: "Added Orders, Customers · Changed Overview · Removed Coupons",
      phrases: [
        {
          kind: "pages_added",
          values: { names: "Orders, Customers", count: 0 },
        },
        { kind: "pages_changed", values: { names: "Overview", count: 0 } },
        { kind: "pages_removed", values: { names: "Coupons", count: 0 } },
      ],
    });
  });

  it("counts the names past the third", () => {
    const after = specOf(
      page("a", "A"),
      page("b", "B"),
      page("c", "C"),
      page("d", "D"),
      page("e", "E"),
    );

    expect(summarizeChange(specOf(), after)).to.deep.equal({
      summary: "Added A, B, C and 2 more",
      phrases: [
        { kind: "pages_added", values: { names: "A, B, C", count: 2 } },
      ],
    });
  });

  it("keeps a page name longer than a phrase value allows within the schema's limit while the summary keeps it whole (fails when the phrase is stored unclipped and the version loses its phrases)", () => {
    const long = "N".repeat(300);
    const [phrase] = summarizeChange(specOf(), specOf(page("a", long))).phrases;

    expect(phrase?.values?.names).to.have.length(200);
    expect(summarizeChange(specOf(), specOf(page("a", long))).summary).to.equal(
      `Added ${long}`,
    );
  });

  it("says when only the order or the settings changed", () => {
    const pages = [page("a", "A"), page("b", "B")];
    const same = specOf(...pages);

    expect(summarizeChange(same, specOf(pages[1], pages[0]))).to.deep.equal({
      summary: "Reordered pages",
      phrases: [{ kind: "reordered" }],
    });
    expect(summarizeChange(same, { ...same, title: "Shop" })).to.deep.equal({
      summary: "Changed mockup settings",
      phrases: [{ kind: "settings" }],
    });
    expect(summarizeChange(same, specOf(...pages))).to.deep.equal({
      summary: "No page changes",
      phrases: [{ kind: "unchanged" }],
    });
  });
});

describe("[unit] mockup history: phrases", () => {
  const project = useProject();
  let mockups = "";
  beforeEach(() => {
    mockups = project();
  });

  const restored = [{ kind: "restored", values: { number: 3 } }];

  it("lists the phrases of a write that gave a summary with them (fails when the phrases are dropped on write or on list)", async () => {
    await recordVersion(mockups, DESK, specOf(page("a", "A")), {
      by: "you",
      at: at(0),
      summary: "Restored version 3",
      phrases: restored,
    });

    const [version] = await listVersions(mockups, DESK);
    expect(version?.summary).to.equal("Restored version 3");
    expect(version?.phrases).to.deep.equal(restored);
  });

  it("lists no phrases for a write with a free-text summary, as an AI write has (fails when the automatic phrases are kept next to a summary they do not say)", async () => {
    await recordVersion(mockups, DESK, specOf(page("a", "A")), {
      by: "ai",
      at: at(0),
      summary: "Start the dashboard",
    });

    const [version] = await listVersions(mockups, DESK);
    expect(version).to.not.have.property("phrases");
  });

  it("replaces the phrases of a version a later write folds into (fails when a fold keeps the phrases of its first write over the summary of its last)", async () => {
    await recordVersion(mockups, DESK, specOf(page("a", "A")), {
      by: "you",
      at: at(0),
      summary: "Restored version 3",
      phrases: restored,
    });
    await recordVersion(mockups, DESK, specOf(page("a", "A"), page("b", "B")), {
      by: "you",
      at: at(1000),
      summary: "Typed by hand",
    });
    const [folded] = await listVersions(mockups, DESK);
    expect(folded?.summary).to.equal("Typed by hand");
    expect(folded).to.not.have.property("phrases");

    await recordVersion(mockups, DESK, specOf(page("a", "A")), {
      by: "you",
      at: at(2000),
    });
    const [automatic] = await listVersions(mockups, DESK);
    expect(automatic?.phrases).to.deep.equal([
      { kind: "created", values: { count: 1 } },
    ]);
  });

  it("records nothing for a spec equal to the newest version, whatever phrases it carries (fails when phrases make an unchanged save record)", async () => {
    const spec = specOf(page("a", "A"));
    await recordVersion(mockups, DESK, spec, { by: "you", at: at(0) });
    const again = await recordVersion(mockups, DESK, spec, {
      by: "you",
      at: at(1000),
      summary: "Restored version 3",
      phrases: restored,
    });

    expect(again).to.equal(undefined);
    expect(await readVersions(mockups, DESK)).to.have.length(1);
  });

  it("lists a version file written before phrases existed (fails when the phrases are required)", async () => {
    await recordVersion(mockups, DESK, specOf(page("a", "A")), {
      by: "you",
      at: at(0),
    });
    const stored = await readVersion(mockups, DESK, 1);
    if (!stored) throw new Error("version 1 was recorded");
    const { seq, at: when, by, summary, spec } = stored;
    await writeFile(
      join(historyDirectory(mockups, DESK), "1.json"),
      JSON.stringify({ seq, at: when, by, summary, spec }),
    );

    const [older] = await listVersions(mockups, DESK);
    expect(older?.summary).to.equal("Created with 1 page");
    expect(older).to.not.have.property("phrases");
  });

  it("drops invalid stored phrases and keeps the version (fails when a bad value hides the version)", async () => {
    await recordVersion(mockups, DESK, specOf(page("a", "A")), {
      by: "you",
      at: at(0),
    });
    const stored = await readVersion(mockups, DESK, 1);
    if (!stored) throw new Error("version 1 was recorded");
    await writeFile(
      join(historyDirectory(mockups, DESK), "1.json"),
      JSON.stringify({
        ...stored,
        phrases: [{ kind: "Not A Kind", values: { count: [1] } }],
      }),
    );

    const [version] = await listVersions(mockups, DESK);
    expect(version?.summary).to.equal("Created with 1 page");
    expect(version).to.not.have.property("phrases");
  });
});
