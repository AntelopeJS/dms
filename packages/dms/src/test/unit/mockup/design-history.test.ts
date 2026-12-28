import path from "node:path";
import { expect } from "chai";
import {
  DEFAULT_DESIGN_SYSTEM,
  designSystemNameSchema,
  mockupDesignSystem,
} from "../../../implementations/dms-builder/engine";
import {
  type DesignUse,
  designVersionAnswer,
  HISTORY_LIMIT,
  keepDesign,
  listDesignVersions,
  mockupWriteGroupSchema,
  readDesignVersion,
  recordDesignWrite,
  restoreDesignVersion,
  writeWithHistory,
} from "../../../mockup";
import {
  createDesignFixture,
  designPath,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "../builder/helpers/design-harness";
import {
  blobNames,
  filesUnder,
  FONT,
  fixtureRoot,
  folderExists,
  folderNames,
  LOGO,
  makeFolder,
  removeFolder,
  themeText,
  writeUnder,
} from "../../helpers/design-versions";

const SYSTEM = DEFAULT_DESIGN_SYSTEM;
const write = (file: string, bytes: string | Buffer) =>
  writeUnder(designPath(""), file, bytes);
const group = (id: string) => mockupWriteGroupSchema.parse(id);

function useFixture(suite: Mocha.Suite | Mocha.Context): void {
  suite.timeout(OP_TIMEOUT);
  beforeEach(() => {
    createDesignFixture();
  });
  afterEach(() => {
    destroyDesignFixture();
  });
}

describe("[unit] the versions of a design system", function () {
  useFixture(this);

  describe("keeping what is on disk", () => {
    it("records a project without design/ as version 1 with no files, by disk", async () => {
      const use = await keepDesign(fixtureRoot(), SYSTEM);

      expect(use).to.deep.equal({ system: "default", seq: 1 });
      const [first] = await listDesignVersions(fixtureRoot(), SYSTEM);
      expect(first).to.include({
        by: "disk",
        summary: "First recorded state",
      });
    });

    it("records nothing when the files did not change since the newest version (fails when every call records)", async () => {
      write("theme.json", themeText("Shop"));
      const first = await keepDesign(fixtureRoot(), SYSTEM);
      const second = await keepDesign(fixtureRoot(), SYSTEM);

      expect(second).to.deep.equal(first);
      expect(await listDesignVersions(fixtureRoot(), SYSTEM)).to.have.length(1);
    });

    it("records a hand edit as a version by disk, and a second edit as another (fails when disk edits fold)", async () => {
      write("theme.json", themeText("Shop"));
      await keepDesign(fixtureRoot(), SYSTEM);
      write("theme.json", themeText("Edited"));
      const edited = await keepDesign(fixtureRoot(), SYSTEM);
      write("theme.json", themeText("Edited again"));
      const again = await keepDesign(fixtureRoot(), SYSTEM);

      expect([edited.seq, again.seq]).to.deep.equal([2, 3]);
      const [newest, middle] = await listDesignVersions(fixtureRoot(), SYSTEM);
      expect(newest).to.include({
        by: "disk",
        summary: "Changed outside the editor",
      });
      expect(middle).to.include({
        by: "disk",
        summary: "Changed outside the editor",
      });
    });
  });
});

describe("[unit] recording a write to a design system", function () {
  useFixture(this);

  describe("recording a write", () => {
    it("records one version by the author with the summary, and a second write another", async () => {
      write("theme.json", themeText("One"));
      await recordDesignWrite(fixtureRoot(), SYSTEM, {
        by: "you",
        summary: "Name the brand One",
      });
      write("theme.json", themeText("Two"));
      await recordDesignWrite(fixtureRoot(), SYSTEM, {
        by: "you",
        summary: "Name the brand Two",
      });

      const versions = await listDesignVersions(fixtureRoot(), SYSTEM);
      expect(
        versions.map(({ seq, by, summary }) => ({ seq, by, summary })),
      ).to.deep.equal([
        { seq: 2, by: "you", summary: "Name the brand Two" },
        { seq: 1, by: "you", summary: "Name the brand One" },
      ]);
    });

    it("folds the writes of one group into one version, and starts another for a new group or none (fails when the group is ignored or never folds)", async () => {
      const record = async (
        brand: string,
        grouped: string | undefined,
      ): Promise<void> => {
        write("theme.json", themeText(brand));
        await recordDesignWrite(fixtureRoot(), SYSTEM, {
          by: "you",
          summary: `Brand ${brand}`,
          ...(grouped && { group: group(grouped) }),
        });
      };
      await record("A", "tuner");
      await record("B", "tuner");
      await record("C", "tuner");
      await record("D", "other");
      await record("E", undefined);

      const versions = await listDesignVersions(fixtureRoot(), SYSTEM);
      expect(versions.map(({ summary }) => summary)).to.deep.equal([
        "Brand E",
        "Brand D",
        "Brand C",
      ]);
    });

    it("lists no page counts, which a design has none of", async () => {
      write("theme.json", themeText("One"));
      await recordDesignWrite(fixtureRoot(), SYSTEM, {
        by: "ai",
        summary: "First",
      });
      write("theme.json", themeText("Two"));
      await recordDesignWrite(fixtureRoot(), SYSTEM, {
        by: "ai",
        summary: "Second",
      });

      for (const version of await listDesignVersions(fixtureRoot(), SYSTEM)) {
        expect(version).to.not.have.property("pages");
      }
    });
  });
});

describe("[unit] the blobs of the versions of a design system", function () {
  useFixture(this);

  describe("blobs", () => {
    it("stores a file the versions share once, and each changed file once (fails when each version stores all its files)", async () => {
      write("theme.json", themeText("One"));
      write("brand/logo.svg", LOGO);
      write("fonts/body.woff2", FONT);
      await keepDesign(fixtureRoot(), SYSTEM);
      write("theme.json", themeText("Two"));
      await keepDesign(fixtureRoot(), SYSTEM);

      expect(blobNames(fixtureRoot(), "default")).to.have.length(4);
    });

    it("deletes the blobs only a pruned version named, and keeps the shared ones (fails when blobs are never pruned, or the shared logo goes with the first version)", async () => {
      write("brand/logo.svg", LOGO);
      const total = HISTORY_LIMIT + 2;
      for (let index = 1; index <= total; index += 1) {
        write("theme.json", themeText(`Brand ${index}`));
        await recordDesignWrite(fixtureRoot(), SYSTEM, {
          by: "you",
          summary: `Version ${index}`,
        });
      }

      const versions = await listDesignVersions(fixtureRoot(), SYSTEM);
      expect(versions).to.have.length(HISTORY_LIMIT);
      expect(blobNames(fixtureRoot(), "default")).to.have.length(
        HISTORY_LIMIT + 1,
      );
      const oldest = versions.at(-1)?.seq ?? 0;
      expect(
        await readDesignVersion(fixtureRoot(), SYSTEM, oldest - 1),
      ).to.equal(undefined);
      const kept = await readDesignVersion(fixtureRoot(), SYSTEM, oldest);
      expect(kept?.files.get("brand/logo.svg")?.equals(LOGO)).to.equal(true);
    });
  });
});

describe("[unit] a write to a design system while its history is read or written", function () {
  useFixture(this);

  const writeBrand = (brand: string, meanwhile: () => Promise<void>) =>
    writeWithHistory(
      fixtureRoot(),
      SYSTEM,
      { by: "you", summary: brand },
      async () => {
        write("theme.json", themeText(brand));
        await meanwhile();
        return { ok: true, data: undefined, changes: [] };
      },
    );
  const summaries = async () =>
    (await listDesignVersions(fixtureRoot(), SYSTEM)).map(
      ({ summary }) => summary,
    );

  it("records one version for a write a read overlaps, and the read answers the version the write replaces (fails when the read records the files that landed as a change made outside, or waits for the write)", async () => {
    write("theme.json", themeText("One"));
    await keepDesign(fixtureRoot(), SYSTEM);
    let read: DesignUse | undefined;

    await writeBrand("Two", async () => {
      read = await keepDesign(fixtureRoot(), SYSTEM);
    });

    expect(read).to.deep.equal({ system: SYSTEM, seq: 1 });
    expect(await summaries()).to.deep.equal(["Two", "First recorded state"]);
  });

  it("records one version for each of two writes sent at once (fails when the second one records the files the first replaced as a change made outside)", async () => {
    write("theme.json", themeText("One"));
    await keepDesign(fixtureRoot(), SYSTEM);
    const soon = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

    await Promise.all([writeBrand("Two", soon), writeBrand("Three", soon)]);

    expect(await summaries()).to.deep.equal([
      "Three",
      "Two",
      "First recorded state",
    ]);
  });
});

describe("[unit] reading a version of a design system", function () {
  useFixture(this);

  describe("reading a version", () => {
    it("answers the files of a version as they were, and nothing for a number it does not hold", async () => {
      write("theme.json", themeText("One"));
      write("brand/logo.svg", LOGO);
      await keepDesign(fixtureRoot(), SYSTEM);
      write("theme.json", themeText("Two"));
      await keepDesign(fixtureRoot(), SYSTEM);

      const old = await readDesignVersion(fixtureRoot(), SYSTEM, 1);

      expect(old?.files.get("theme.json")?.toString("utf8")).to.equal(
        themeText("One"),
      );
      expect(old?.files.get("brand/logo.svg")?.equals(LOGO)).to.equal(true);
      expect(await readDesignVersion(fixtureRoot(), SYSTEM, 9)).to.equal(
        undefined,
      );
    });

    it("answers a version whose layout the builder cannot read with its compiled values, and no document", async () => {
      write("theme.json", themeText("One"));
      write("tokens/base.tokens.json", "{}\n");
      await keepDesign(fixtureRoot(), SYSTEM);

      const answer = await designVersionAnswer(fixtureRoot(), SYSTEM, 1);

      expect(answer.ok).to.equal(true);
      if (!answer.ok) return;
      expect(answer.data.preview.values.light).to.have.property("--ui-radius");
      expect(answer.data.document).to.equal(undefined);
    });

    it("answers a missing version as not found", async () => {
      await keepDesign(fixtureRoot(), SYSTEM);

      const answer = await designVersionAnswer(fixtureRoot(), SYSTEM, 7);

      expect(answer).to.deep.include({ ok: false });
      expect(!answer.ok && answer.error.code).to.equal("not_found");
    });
  });
});

describe("[unit] restoring a version of a design system", function () {
  useFixture(this);

  describe("restoring a version", () => {
    async function twoVersions(): Promise<Map<string, string>> {
      write("theme.json", themeText("Old"));
      write("brand/logo.svg", LOGO);
      write("fonts/body.woff2", FONT);
      await keepDesign(fixtureRoot(), SYSTEM);
      const old = filesUnder(designPath(""));
      write("theme.json", themeText("New"));
      removeFolder(designPath("brand"));
      removeFolder(designPath("fonts"));
      await recordDesignWrite(fixtureRoot(), SYSTEM, {
        by: "you",
        summary: "Rename",
      });
      return old;
    }

    it("brings back exactly the old files, a logo and a font included, and removes the ones added since", async () => {
      const old = await twoVersions();
      write("brand/extra.svg", LOGO);

      const restored = await restoreDesignVersion(fixtureRoot(), SYSTEM, 1);

      expect(restored.ok && restored.data.seq).to.equal(4);
      expect(filesUnder(designPath(""))).to.deep.equal(old);
    });

    it("records Restored version N, sealed, made from that version, after keeping a hand edit as a version by disk", async () => {
      await twoVersions();
      write("theme.json", themeText("Hand edit"));

      await restoreDesignVersion(fixtureRoot(), SYSTEM, 1);

      const [restored, edit] = await listDesignVersions(fixtureRoot(), SYSTEM);
      expect(restored).to.include({
        seq: 4,
        by: "you",
        summary: "Restored version 1",
        parent: 1,
      });
      expect(edit).to.include({ seq: 3, by: "disk" });
    });

    it("refuses a version that no longer compiles and writes nothing (fails when the check runs after the write)", async () => {
      write("theme.json", "{ not json");
      await keepDesign(fixtureRoot(), SYSTEM);
      write("theme.json", themeText("Fine"));
      await recordDesignWrite(fixtureRoot(), SYSTEM, {
        by: "you",
        summary: "Fix",
      });
      const before = filesUnder(designPath(""));

      const restored = await restoreDesignVersion(fixtureRoot(), SYSTEM, 1);

      expect(!restored.ok && restored.error.code).to.equal("invalid_config");
      expect(filesUnder(designPath(""))).to.deep.equal(before);
      expect(await listDesignVersions(fixtureRoot(), SYSTEM)).to.have.length(2);
    });

    it("writes nothing and answers the number when the newest version is restored", async () => {
      write("theme.json", themeText("Old"));
      await keepDesign(fixtureRoot(), SYSTEM);
      write("theme.json", themeText("New"));
      await recordDesignWrite(fixtureRoot(), SYSTEM, {
        by: "you",
        summary: "Rename",
      });
      const before = filesUnder(designPath(""));

      const restored = await restoreDesignVersion(fixtureRoot(), SYSTEM, 2);

      expect(restored.ok && restored.data.seq).to.equal(2);
      expect(filesUnder(designPath(""))).to.deep.equal(before);
      expect(await listDesignVersions(fixtureRoot(), SYSTEM)).to.have.length(2);
    });

    it("answers not found for a version it does not hold, without recording the files on disk", async () => {
      write("theme.json", themeText("Old"));

      const restored = await restoreDesignVersion(fixtureRoot(), SYSTEM, 4);

      expect(!restored.ok && restored.error.code).to.equal("not_found");
      expect(folderExists(path.join(fixtureRoot(), ".antelope"))).to.equal(
        false,
      );
    });

    it("keeps a named system's folder when the restored version holds no file", async () => {
      const name = designSystemNameSchema.parse("shop");
      const folder = path.join(fixtureRoot(), "design-systems", "shop");
      makeFolder(folder);
      await keepDesign(fixtureRoot(), name);
      writeUnder(folder, "theme.json", themeText("Shop"));
      await recordDesignWrite(fixtureRoot(), name, {
        by: "you",
        summary: "Name it",
      });

      await restoreDesignVersion(fixtureRoot(), name, 1);

      expect(folderExists(folder)).to.equal(true);
      expect(folderNames(folder)).to.deep.equal([]);
    });
  });
});

describe("[unit] the design system a mockup draws with", function () {
  useFixture(this);

  describe("the system a mockup draws with", () => {
    it("is the platform system without a design field, and with one that names no listed system", () => {
      expect(mockupDesignSystem(fixtureRoot(), {})).to.equal("default");
      expect(mockupDesignSystem(fixtureRoot(), { design: "ghost" })).to.equal(
        "default",
      );
    });

    it("is the system a spec names when the project lists it", () => {
      makeFolder(path.join(fixtureRoot(), "design-systems", "kiosk"));

      expect(mockupDesignSystem(fixtureRoot(), { design: "kiosk" })).to.equal(
        "kiosk",
      );
    });
  });
});
