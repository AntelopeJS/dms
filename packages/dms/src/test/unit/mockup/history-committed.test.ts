import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import {
  amendNewest,
  COALESCE_WINDOW_MS,
  countAnnotationsByVersion,
  deleteVersion,
  forgetHistory,
  historyDirectory,
  type JsonObject,
  legacyHistoryDirectory,
  listVersions,
  markSent,
  readSentImage,
  readVersion,
  readVersions,
  recordVersion,
  removeUnusedPictures,
  sealDrawnVersion,
  writeView,
} from "../../../mockup";
import {
  at,
  DESK,
  page,
  specOf,
  useProject,
  writeLegacyHistory,
} from "../../helpers/mockup-history";

const DAY = 24 * 60 * 60 * 1000;

const pagesSchema = z.array(z.object({ title: z.string() }));

/** A note of a version 2 annotations file, written before the history moved, pinned on the version that had the number `version`. */
function note(id: string, version: number) {
  return {
    id,
    anchor: { block: "a", steps: [] },
    text: `On version ${version}`,
    status: "open",
    createdAt: at(0).toISOString(),
    version,
  };
}

/** Every file of `folder` with its text, by name. */
async function snapshot(folder: string): Promise<Array<[string, string]>> {
  return Promise.all(
    (await folderOf(folder)).map(async (file): Promise<[string, string]> => [
      file,
      await readFile(join(folder, file), "utf8"),
    ]),
  );
}

async function folderOf(path: string): Promise<string[]> {
  try {
    return (await readdir(path)).sort();
  } catch {
    return [];
  }
}

function git(cwd: string, ...args: string[]): string {
  const run = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (run.status !== 0) {
    throw new Error(`git ${args.join(" ")}: ${run.stdout}${run.stderr}`);
  }
  return run.stdout;
}

describe("[unit] mockup history: moving the history kept outside the mockup", () => {
  const project = useProject();
  let mockups = "";
  beforeEach(() => {
    mockups = project();
  });

  const legacy: Array<JsonObject & { seq: number }> = [
    {
      seq: 3,
      at: at(0).toISOString(),
      by: "ai",
      summary: "Created with 1 page",
      phrases: [{ kind: "created", values: { count: 1 } }],
      group: "reply-1",
      spec: specOf(page("a", "A")),
      uses: { Card: { seq: 2, definition: { type: "KpiCard" } } },
      design: { system: "default", seq: 4 },
    },
    {
      seq: 4,
      at: at(DAY).toISOString(),
      by: "you",
      summary: "Added B",
      pages: { added: 1, changed: 0, removed: 0 },
      spec: specOf(page("a", "A"), page("b", "B")),
    },
    {
      seq: 6,
      at: at(2 * DAY).toISOString(),
      by: "you",
      summary: "Restored version 3",
      sealed: true,
      parent: 3,
      spec: specOf(page("a", "A")),
      uses: { Card: { seq: 2, definition: { type: "KpiCard" } } },
    },
  ];

  it("moves every version over with its number, its parent and all it held, and leaves the old folder as it was (fails when a version, a field or a lineage is lost, or the old folder changes)", async () => {
    await writeLegacyHistory(mockups, DESK, legacy);
    const before = await snapshot(legacyHistoryDirectory(mockups, DESK));

    const listed = await listVersions(mockups, DESK);
    const read = await readVersions(mockups, DESK);

    expect(listed.map(({ seq, parent }) => [seq, parent])).to.deep.equal([
      [6, 3],
      [4, 3],
      [3, undefined],
    ]);
    expect(read).to.deep.equal(
      legacy.map(({ seq, parent: _parent, ...rest }) => ({
        ...rest,
        seq,
        ...(seq !== 3 && { parent: 3 }),
      })),
    );
    expect(await snapshot(legacyHistoryDirectory(mockups, DESK))).to.deep.equal(
      before,
    );
  });

  it("keeps each note pinned on an old version before the move on that version (fails when a note names a version by a number the moved files no longer go by)", async () => {
    await writeLegacyHistory(mockups, DESK, legacy);
    await writeFile(
      join(mockups, "desk", "annotations.json"),
      JSON.stringify({
        version: 2,
        annotations: [note("n4", 4), note("n6", 6)],
      }),
    );

    const counts = await countAnnotationsByVersion(DESK, mockups);

    expect([...counts]).to.deep.equal([
      [4, 1],
      [6, 1],
    ]);
  });

  it("moves the old versions once: a later read, a new process or a history folder gone in a checkout brings none back (fails when a deleted or dropped version comes back from the old folder)", async () => {
    await writeLegacyHistory(mockups, DESK, legacy);
    await listVersions(mockups, DESK);
    await deleteVersion(mockups, DESK, 4);
    forgetHistory(mockups, DESK);

    expect(
      (await listVersions(mockups, DESK)).map(({ seq }) => seq),
    ).to.deep.equal([6, 3]);

    await rm(historyDirectory(mockups, DESK), { recursive: true, force: true });
    forgetHistory(mockups, DESK);
    expect(await listVersions(mockups, DESK)).to.deep.equal([]);
    expect(await folderOf(legacyHistoryDirectory(mockups, DESK))).to.deep.equal(
      ["3.json", "4.json", "6.json"],
    );
  });

  it("goes on from the moved versions: the next write is a version past the highest, made from the newest (fails when numbers start again or the old folder is read twice)", async () => {
    await writeLegacyHistory(mockups, DESK, legacy);
    await recordVersion(mockups, DESK, specOf(page("c", "C")), {
      by: "ai",
      at: at(10 * DAY),
    });

    const [newest] = await listVersions(mockups, DESK);
    expect(newest).to.include({ seq: 7, parent: 6 });
    expect((await readVersion(mockups, DESK, 3))?.spec).to.deep.equal(
      specOf(page("a", "A")),
    );
  });

  it("leaves the old folder in place when the mockup's history already holds versions a colleague committed (fails when a local history is mixed into it or deleted)", async () => {
    await recordVersion(mockups, DESK, specOf(page("z", "Committed")), {
      by: "you",
      at: at(0),
    });
    await writeLegacyHistory(mockups, DESK, legacy);

    expect(
      (await readVersions(mockups, DESK)).map(({ spec }) => spec),
    ).to.deep.equal([specOf(page("z", "Committed"))]);
    expect(await folderOf(legacyHistoryDirectory(mockups, DESK))).to.deep.equal(
      ["3.json", "4.json", "6.json"],
    );
  });
});

describe("[unit] mockup history: two branches that both added versions", () => {
  const project = useProject();
  let mockups = "";
  let root = "";
  beforeEach(() => {
    mockups = project();
    root = join(mockups, "..");
    git(root, "init", "-q", "-b", "main");
    git(root, "config", "user.email", "test@example.com");
    git(root, "config", "user.name", "Test");
    git(root, "config", "commit.gpgsign", "false");
  });

  async function record(title: string, offset: number): Promise<void> {
    await recordVersion(mockups, DESK, specOf(page("a", title)), {
      by: "you",
      at: at(offset),
    });
  }

  function commit(message: string): void {
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", message);
  }

  async function titleOf(seq: number): Promise<string> {
    const version = await readVersion(mockups, DESK, seq);
    const title = pagesSchema.parse(version?.spec.pages)[0]?.title;
    if (title === undefined) throw new Error(`version ${seq} has no page`);
    return title;
  }

  it("merge in git without a conflict, and the history lists every version of both, each read back as it was written, and a version deleted after the merge leaves the others their numbers (fails when a version file of one branch replaces the other's, or a delete renumbers the versions above it)", async () => {
    for (const [index, title] of ["Base 1", "Base 2", "Base 3"].entries()) {
      await record(title, index * DAY);
    }
    commit("base");
    git(root, "checkout", "-q", "-b", "first");
    await record("First 1", 10 * DAY);
    await record("First 2", 11 * DAY);
    commit("first");
    git(root, "checkout", "-q", "main");
    git(root, "checkout", "-q", "-b", "second");
    await record("Second 1", 10 * DAY + COALESCE_WINDOW_MS * 3);
    await record("Second 2", 12 * DAY);
    await record("Second 3", 13 * DAY);
    commit("second");
    git(root, "checkout", "-q", "first");

    git(root, "merge", "-q", "--no-edit", "second");

    const listed = await listVersions(mockups, DESK);
    const titles = new Map(
      await Promise.all(
        listed.map(async ({ seq }) => [seq, await titleOf(seq)] as const),
      ),
    );
    expect([...titles.values()].sort()).to.deep.equal([
      "Base 1",
      "Base 2",
      "Base 3",
      "First 1",
      "First 2",
      "Second 1",
      "Second 2",
      "Second 3",
    ]);
    expect(listed.map(({ seq }) => seq)).to.deep.equal([
      8, 7, 6, 5, 4, 3, 2, 1,
    ]);
    const seqOf = (title: string) =>
      [...titles].find(([, written]) => written === title)?.[0];
    const parentOf = (title: string) =>
      listed.find(({ seq }) => seq === seqOf(title))?.parent;
    expect(parentOf("First 1")).to.equal(seqOf("Base 3"));
    expect(parentOf("Second 1")).to.equal(seqOf("Base 3"));
    expect(parentOf("Second 3")).to.equal(seqOf("Second 2"));

    await deleteVersion(mockups, DESK, seqOf("First 1") ?? 0);
    const kept = await listVersions(mockups, DESK);
    expect(
      await Promise.all(kept.map(async ({ seq }) => [seq, await titleOf(seq)])),
    ).to.deep.equal([...titles].filter(([, title]) => title !== "First 1"));
  });

  it("merge the histories two people each moved from their own folder outside the mockup, every version reading as it was there (fails when the two moves name their version files alike)", async () => {
    await writeFile(join(root, ".gitignore"), ".antelope/\n");
    await writeFile(join(mockups, "desk", "spec.json"), "{}\n");
    commit("base");
    async function moveOwn(titles: string[], start: number): Promise<void> {
      await rm(join(root, ".antelope"), { recursive: true, force: true });
      await writeLegacyHistory(
        mockups,
        DESK,
        titles.map((title, index) => ({
          seq: index + 1,
          at: at(start + index * DAY).toISOString(),
          by: "you",
          summary: title,
          spec: specOf(page("a", title)),
        })),
      );
      forgetHistory(mockups, DESK);
      await listVersions(mockups, DESK);
    }
    git(root, "checkout", "-q", "-b", "first");
    await moveOwn(["First 1", "First 2"], 0);
    commit("first");
    git(root, "checkout", "-q", "main");
    git(root, "checkout", "-q", "-b", "second");
    await moveOwn(["Second 1", "Second 2", "Second 3"], COALESCE_WINDOW_MS);
    commit("second");

    git(root, "merge", "-q", "--no-edit", "first");
    forgetHistory(mockups, DESK);

    const read = await readVersions(mockups, DESK);
    const written = ["First 1", "First 2", "Second 1", "Second 2", "Second 3"];
    expect(read.map(({ spec }) => JSON.stringify(spec)).sort()).to.deep.equal(
      written.map((title) => JSON.stringify(specOf(page("a", title)))).sort(),
    );
  });
});

const first = specOf(page("a", "A"), page("b", "B"));
const second = specOf(page("a", "A"), page("b", "B, renamed"));
const webp = (label: string) =>
  Buffer.concat([Buffer.from("RIFF\0\0\0\0WEBP"), Buffer.from(label)]);
const picture = (label: string) => ({
  thumbnail: webp(`${label} small`),
  full: webp(`${label} full`),
  height: 480,
});
const digest = (bytes: Buffer) =>
  createHash("sha1").update(bytes).digest("hex");
const digestsOf = (label: string) => ({
  thumbnail: digest(webp(`${label} small`)),
  full: digest(webp(`${label} full`)),
  height: 480,
});

/** A project whose mockup `desk` holds two versions, `first` and `second`, a day apart; answers where its mockups live. */
function useSentProject(): () => string {
  const project = useProject();
  let mockups = "";
  beforeEach(async () => {
    mockups = project();
    await recordVersion(mockups, DESK, first, { by: "ai", at: at(0) });
    await recordVersion(mockups, DESK, second, { by: "you", at: at(DAY) });
  });
  return () => mockups;
}

describe("[unit] mockup history: versions sent to a customer", () => {
  const project = useSentProject();
  let mockups = "";
  beforeEach(() => {
    mockups = project();
  });

  it("marks the version whose spec was sent, with the space of a customer file of one, and keeps the picture of each page it was sent with, an unchanged page's images once (fails when another version is marked, the space is lost, or an image is copied per sending)", async () => {
    const sentFirst = await markSent(mockups, DESK, first, {
      via: "customer-file",
      pictures: new Map([
        ["a", picture("a")],
        ["b", picture("b")],
      ]),
      at: at(2 * DAY),
    });
    const sentSecond = await markSent(mockups, DESK, second, {
      via: "customer-file",
      pictures: new Map([
        ["a", picture("a")],
        ["b", picture("b, renamed")],
      ]),
      space: "counter",
      at: at(3 * DAY),
    });

    expect([sentFirst, sentSecond]).to.deep.equal([1, 2]);
    const [newest, oldest] = await listVersions(mockups, DESK);
    expect(oldest?.sent).to.deep.equal([
      {
        at: at(2 * DAY).toISOString(),
        via: "customer-file",
        pages: {
          a: digestsOf("a").thumbnail,
          b: digestsOf("b").thumbnail,
        },
        pictures: { a: digestsOf("a"), b: digestsOf("b") },
      },
    ]);
    expect(newest?.sent?.[0]?.space).to.equal("counter");
    expect(newest?.sent?.[0]?.pictures).to.deep.equal({
      a: digestsOf("a"),
      b: digestsOf("b, renamed"),
    });
    expect(
      await folderOf(join(historyDirectory(mockups, DESK), "images")),
    ).to.have.length(6);
  });

  it("keeps a sent version as it was sent: a stamp leaves it, and a write by the same author right after starts a new version (fails when the stamp rewrites it, or the write folds into the version the customer received)", async () => {
    await markSent(mockups, DESK, second, {
      via: "pdf",
      pictures: new Map(),
      at: at(DAY + 1000),
    });
    await amendNewest(mockups, DESK, second, {
      ...second,
      title: "Stamped",
    });
    expect((await readVersion(mockups, DESK, 2))?.spec).to.deep.equal(second);
    const third = specOf(page("a", "A"), page("b", "B, again"));
    await recordVersion(mockups, DESK, third, {
      by: "you",
      at: at(DAY + COALESCE_WINDOW_MS / 2),
    });

    const listed = await listVersions(mockups, DESK);
    expect(listed.map(({ seq, sent }) => [seq, sent?.length])).to.deep.equal([
      [3, undefined],
      [2, 1],
      [1, undefined],
    ]);
    expect((await readVersion(mockups, DESK, 2))?.spec).to.deep.equal(second);
  });

  it("lets no write fold into the version an export draws, so the drawing marks that version once it ends (fails when a write while it draws rewrites the drawn version and no version holds what was sent)", async () => {
    expect(await sealDrawnVersion(mockups, DESK, second)).to.equal(2);
    await recordVersion(mockups, DESK, specOf(page("a", "While drawing")), {
      by: "you",
      at: at(DAY + 1000),
    });

    const marked = await markSent(mockups, DESK, second, {
      via: "pdf",
      pictures: new Map(),
    });

    expect(marked).to.equal(2);
    expect(
      (await listVersions(mockups, DESK)).map(({ seq }) => seq),
    ).to.deep.equal([3, 2, 1]);
  });

  it("marks no version for a spec no version holds, and lists the versions never sent without a mark (fails when a sending lands on the newest version whatever was sent)", async () => {
    const marked = await markSent(mockups, DESK, specOf(page("x", "X")), {
      via: "pdf",
      pictures: new Map(),
    });

    expect(marked).to.equal(undefined);
    expect(
      (await listVersions(mockups, DESK)).map((version) => version.sent),
    ).to.deep.equal([undefined, undefined]);
  });
});

describe("[unit] mockup history: the pictures a version was sent with", () => {
  const project = useSentProject();
  let mockups = "";
  beforeEach(() => {
    mockups = project();
  });

  it("still serves the pictures an old version was sent with, once later versions were made, sent and drawn and the unused pictures cleaned (fails when a later sending replaces them, or the cleaning deletes the pictures a sending names)", async () => {
    const folder = historyDirectory(mockups, DESK);
    await markSent(mockups, DESK, first, {
      via: "customer-file",
      pictures: new Map([["b", picture("b")]]),
    });
    await recordVersion(mockups, DESK, specOf(page("c", "C")), {
      by: "ai",
      at: at(5 * DAY),
    });
    await markSent(mockups, DESK, specOf(page("c", "C")), {
      via: "customer-file",
      pictures: new Map([["b", picture("c")]]),
    });
    await writeView(folder, {
      id: 3,
      content: "0".repeat(40),
      at: at(5 * DAY).toISOString(),
      title: "Desk",
      pages: [{ id: "c", title: "C", picture: digestsOf("c") }],
      diagram: { frames: [], sections: [], arrows: [] },
      spaces: [],
      flows: [],
      keys: { c: "1".repeat(40) },
    });
    await removeUnusedPictures(folder);

    const oldest = (await listVersions(mockups, DESK)).at(-1);
    const sent = oldest?.sent?.[0]?.pictures?.b;
    if (sent === undefined) throw new Error("version 1 was sent with b");
    expect(await readSentImage(mockups, DESK, sent.thumbnail)).to.deep.equal({
      bytes: webp("b small"),
      type: "image/webp",
    });
    expect(await readSentImage(mockups, DESK, sent.full)).to.deep.equal({
      bytes: webp("b full"),
      type: "image/webp",
    });
  });

  it("serves the PNG a version was sent with before its pages were drawn ahead, with its type (fails when an older sending loses its images)", async () => {
    const png = Buffer.from("\x89PNG b");
    const images = join(historyDirectory(mockups, DESK), "images");
    await mkdir(images, { recursive: true });
    await writeFile(join(images, `${digest(png)}.png`), png);
    await removeUnusedPictures(historyDirectory(mockups, DESK));

    expect(await readSentImage(mockups, DESK, digest(png))).to.deep.equal({
      bytes: png,
      type: "image/png",
    });
  });
});
