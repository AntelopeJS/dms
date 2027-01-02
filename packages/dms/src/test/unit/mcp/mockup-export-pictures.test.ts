import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { pictureStore } from "../../../mcp/mockup-export";
import { mockupNameSchema, type PictureDigest } from "../../../mockup";

const DESK = mockupNameSchema.parse("desk");

/** A WebP picture as the viewer encodes it, whose bytes name `label`. */
const encoded = (label: string) => {
  const url = (size: string) =>
    `data:image/webp;base64,${Buffer.concat([Buffer.from("RIFF\0\0\0\0WEBP"), Buffer.from(`${label} ${size}`)]).toString("base64")}`;
  return { thumbnail: url("small"), full: url("full"), height: 480 };
};

const key = (n: number): PictureDigest => String(n).padStart(40, "0");

/** The view of version `id`, whose one page shows `picture` under the input key `key(id)`. */
function viewOf(id: number, picture: { thumbnail: string; full: string }) {
  return {
    id,
    content: key(id),
    at: new Date(id).toISOString(),
    title: "Desk",
    pages: [
      { id: "home", title: "Home", picture: { ...picture, height: 480 } },
    ],
    diagram: { frames: [], sections: [], arrows: [] },
    spaces: [],
    flows: [],
    keys: { home: key(id) },
  };
}

function git(cwd: string, ...args: string[]): string {
  const run = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return run.stdout;
}

describe("[unit] the pictures drawn ahead without a staging", () => {
  let root = "";
  let mockups = "";
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-pictures-"));
    mockups = join(root, "mockups");
    await mkdir(join(mockups, DESK), { recursive: true });
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("leaves git's status empty in a project whose .gitignore names nothing (fails when the folder does not ignore itself, so each version drawn adds files to commit)", async () => {
    git(root, "init", "-q");
    const store = pictureStore(mockups, false);

    const kept = await store.keep(DESK, key(1), encoded("home"));
    await store.writeView(DESK, viewOf(1, kept.picture));

    expect(
      git(root, "status", "--porcelain", "--untracked-files=all"),
    ).to.equal("");
  });

  it("keeps the views of the 3 newest versions and the pictures they show once cleaned, and reuses none of the others (fails when the folder grows with each version drawn, or still offers a picture it deleted)", async () => {
    const store = pictureStore(mockups, false);
    for (const id of [1, 2, 3, 4, 5]) {
      const kept = await store.keep(DESK, key(id), encoded(`home ${id}`));
      await store.writeView(DESK, viewOf(id, kept.picture));
    }

    await store.clean(DESK);

    const folder = join(root, ".antelope", "mockup-pictures", DESK);
    expect((await readdir(join(folder, "views"))).sort()).to.deep.equal([
      "3.json",
      "4.json",
      "5.json",
    ]);
    expect(await readdir(join(folder, "images"))).to.have.length(6);
    expect([...(await store.known(DESK)).keys()].sort()).to.deep.equal([
      key(3),
      key(4),
      key(5),
    ]);
  });
});
