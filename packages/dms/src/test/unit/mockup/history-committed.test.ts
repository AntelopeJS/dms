import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import {
  COALESCE_WINDOW_MS,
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

  it("merge in git without a conflict, and the history lists every version of both, each read back as it was written (fails when a version file of one branch replaces the other's)", async () => {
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
        listed.map(async ({ seq }) => {
          const version = await readVersion(mockups, DESK, seq);
          const [first] = pagesSchema.parse(version?.spec.pages);
          return [seq, first?.title] as const;
        }),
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
  });
});

describe("[unit] mockup history: versions sent to a customer", () => {
  const project = useProject();
  let mockups = "";
  beforeEach(() => {
    mockups = project();
  });

  const first = specOf(page("a", "A"), page("b", "B"));
  const second = specOf(page("a", "A"), page("b", "B, renamed"));
  const png = (label: string) => Buffer.from(`\x89PNG ${label}`);
  const digest = (bytes: Buffer) =>
    createHash("sha1").update(bytes).digest("hex");

  beforeEach(async () => {
    await recordVersion(mockups, DESK, first, { by: "ai", at: at(0) });
    await recordVersion(mockups, DESK, second, { by: "you", at: at(DAY) });
  });

  it("marks the version whose spec was sent, and keeps the image of each page it was sent with, an unchanged page's image once (fails when another version is marked, or an image is copied per sending)", async () => {
    const sentFirst = await markSent(mockups, DESK, first, {
      via: "pdf",
      images: new Map([
        ["a", png("a")],
        ["b", png("b")],
      ]),
      at: at(2 * DAY),
    });
    const sentSecond = await markSent(mockups, DESK, second, {
      via: "customer-file",
      images: new Map([
        ["a", png("a")],
        ["b", png("b, renamed")],
      ]),
      at: at(3 * DAY),
    });

    expect([sentFirst, sentSecond]).to.deep.equal([1, 2]);
    const [newest, oldest] = await listVersions(mockups, DESK);
    expect(oldest?.sent).to.deep.equal([
      {
        at: at(2 * DAY).toISOString(),
        via: "pdf",
        pages: { a: digest(png("a")), b: digest(png("b")) },
      },
    ]);
    expect(newest?.sent?.[0]?.pages).to.deep.equal({
      a: digest(png("a")),
      b: digest(png("b, renamed")),
    });
    expect(
      await folderOf(join(historyDirectory(mockups, DESK), "images")),
    ).to.have.length(3);
  });

  it("still serves the images an old version was sent with once later versions were made and sent (fails when a later sending replaces them)", async () => {
    await markSent(mockups, DESK, first, {
      via: "pdf",
      images: new Map([["b", png("b")]]),
    });
    await recordVersion(mockups, DESK, specOf(page("c", "C")), {
      by: "ai",
      at: at(5 * DAY),
    });
    await markSent(mockups, DESK, specOf(page("c", "C")), {
      via: "pdf",
      images: new Map([["b", png("c")]]),
    });

    const oldest = (await listVersions(mockups, DESK)).at(-1);
    const image = oldest?.sent?.[0]?.pages.b;
    if (image === undefined) throw new Error("version 1 was sent with b");
    expect(await readSentImage(mockups, DESK, image)).to.deep.equal(png("b"));
  });

  it("keeps a sent version as it was sent: a write by the same author right after starts a new version (fails when the write folds into the version the customer received)", async () => {
    await markSent(mockups, DESK, second, {
      via: "pdf",
      images: new Map(),
      at: at(DAY + 1000),
    });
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

  it("marks no version for a spec no version holds, and lists the versions never sent without a mark (fails when a sending lands on the newest version whatever was sent)", async () => {
    const marked = await markSent(mockups, DESK, specOf(page("x", "X")), {
      via: "pdf",
      images: new Map(),
    });

    expect(marked).to.equal(undefined);
    expect(
      (await listVersions(mockups, DESK)).map((version) => version.sent),
    ).to.deep.equal([undefined, undefined]);
  });
});
