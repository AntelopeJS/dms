import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import {
  drawPictures,
  localFrontendDigest,
  pictureStore,
} from "../../../mcp/mockup-export";
import type { BrowserContext, Page } from "../../../mcp/page-verify";
import {
  mockupNameSchema,
  type PictureDigest,
  readIdentifiedVersions,
  recordVersion,
} from "../../../mockup";
import { modulesVersion, signalModulesChanged } from "../../../store";
import { budget } from "../../helpers/budgets";
import { domPage } from "../../helpers/dom-page";
import { studioBrowser } from "../../helpers/studio-browser";

const DESK = mockupNameSchema.parse("desk");
const DRAWN_WHEN_READY = budget("mockupExport", "picturesDrawnWhenReady");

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

  it("keeps the views of the history's 3 newest versions, the pictures they show and those a failed drawing kept or reused, once cleaned, and reuses none of the others (fails when the folder grows with each version drawn, when the newer views another branch left outlive this branch's, when a failed drawing's pictures are all deleted or all kept, or when it loses one it reused from a view it prunes)", async () => {
    const store = pictureStore(mockups, false);
    const record = (n: number) =>
      recordVersion(
        mockups,
        DESK,
        { version: 1, pages: [{ id: "home", title: `Home ${n}` }] },
        { by: "you", at: new Date(Date.UTC(2026, 0, n)), sealed: true },
      );
    for (const n of [1, 2, 3, 4, 5]) await record(n);

    const ids = (await readIdentifiedVersions(mockups, DESK)).map(
      ({ id }) => id,
    );
    const otherBranch = [Math.max(...ids) + 1, Math.max(...ids) + 2];
    for (const id of [...ids, ...otherBranch]) {
      const kept = await store.keep(DESK, key(id), encoded(`home ${id}`));
      await store.writeView(DESK, viewOf(id, kept.picture));
    }
    await store.keep(DESK, key(98), encoded("failed, kept"));
    await store.keep(DESK, key(99), encoded("failed, dropped"));

    await store.clean(DESK, new Set([key(98)]));

    const folder = join(root, ".antelope", "mockup-pictures", DESK);
    const newest = ids.slice(-3);
    expect((await readdir(join(folder, "views"))).sort()).to.deep.equal(
      newest.map((id) => `${id}.json`).sort(),
    );
    expect(await readdir(join(folder, "images"))).to.have.length(8);
    expect([...(await store.known(DESK)).keys()].sort()).to.deep.equal(
      [...newest.map(key), key(98)].sort(),
    );

    await record(6);
    const sixth = (await readIdentifiedVersions(mockups, DESK)).at(-1)?.id ?? 0;
    const restarted = pictureStore(mockups, false);
    const drawn = await restarted.keep(DESK, key(sixth), encoded("home 6"));
    await restarted.writeView(DESK, viewOf(sixth, drawn.picture));
    const [pruned = 0, ...shown] = newest;

    await restarted.clean(DESK, new Set([key(sixth), key(pruned)]));

    expect((await readdir(join(folder, "views"))).sort()).to.deep.equal(
      [...shown, sixth].map((id) => `${id}.json`).sort(),
    );
    expect([...(await restarted.known(DESK)).keys()].sort()).to.deep.equal(
      [...shown, sixth, pruned].map(key).sort(),
    );
  });

  it("draws no page of an export whose every picture is ready, and hands each of them (fails when a ready picture is drawn again)", async () => {
    const store = pictureStore(mockups, false);
    const keys = new Map([
      ["home", key(1)],
      ["home~empty", key(2)],
    ]);
    for (const [target, pageKey] of keys) {
      await store.keep(DESK, pageKey, encoded(target));
    }
    let drawn = 0;
    const tab: Page = {
      ...domPage({ content: "" }),
      goto: async () => {
        drawn += 1;
        throw new Error("net::ERR_ABORTED");
      },
    };
    const context: BrowserContext = {
      ...domPage({ content: "" }).context(),
      newPage: async () => tab,
    };

    const result = await drawPictures({
      store,
      request: {
        name: DESK,
        pages: [
          { id: "home", hasBlocks: false },
          {
            id: "home~empty",
            hasBlocks: false,
            state: { page: "home", name: "empty" },
          },
        ],
        origin: "http://dms.test",
      },
      keys,
      drawnKeys: [],
      control: {
        onDrawn: () => undefined,
        signal: new AbortController().signal,
      },
      open: async () => ({ context, close: async () => undefined }),
    });

    expect(drawn).to.be.at.most(DRAWN_WHEN_READY);
    expect([...result.pictures.keys()].sort()).to.deep.equal([
      "home",
      "home~empty",
    ]);
  });
});

describe("[unit] a drawing of the pictures while the project changes", () => {
  let mockups = "";
  beforeEach(async () => {
    mockups = join(await mkdtemp(join(tmpdir(), "dms-pictures-")), "mockups");
    await mkdir(join(mockups, DESK), { recursive: true });
  });
  afterEach(() => rm(join(mockups, ".."), { recursive: true, force: true }));

  it("keeps for later drawings a picture drawn while the project stayed as its key read it, and none drawn while a module changed (fails when a picture of a project that reloaded as it drew stays reusable under the key read before)", async () => {
    const store = pictureStore(mockups, false);
    const draw = async (pageKey: PictureDigest, onLoad?: () => void) => {
      const served = {
        modules: modulesVersion(),
        frontend: await localFrontendDigest(),
      };
      const browser = studioBrowser({
        encode: async () => encoded("home"),
        ...(onLoad && { onLoad }),
      });
      const drawn = await drawPictures({
        store,
        request: {
          name: DESK,
          pages: [{ id: "home", hasBlocks: false }],
          origin: "http://dms.test",
        },
        keys: new Map([["home", pageKey]]),
        drawnKeys: [],
        served,
        control: {
          onDrawn: () => undefined,
          signal: new AbortController().signal,
        },
        open: browser.open,
      });
      return drawn.pictures.has("home");
    };

    const drawn = [
      await draw(key(7)),
      await draw(key(8), signalModulesChanged),
    ];
    const known = await store.known(DESK);

    expect({
      drawn,
      kept: [known.has(key(7)), known.has(key(8))],
    }).to.deep.equal({ drawn: [true, true], kept: [true, false] });
  });
});
