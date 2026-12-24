import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import {
  type CaptureFiles,
  MockupOwnerController,
  PageCaptureStore,
  parseMockupName,
  parsePageCapture,
  writeAtomically,
} from "../../../mockup";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { createClient } from "../../helpers/http";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";

const BASE = `${MOCKUP_API}/desk/captures`;

const spec = (...ids: string[]) =>
  JSON.stringify({
    version: 1,
    title: "Desk",
    pages: ids.map((id) => ({
      id,
      title: id,
      tree: [{ type: "KpiCard", options: {} }],
    })),
  });

const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x1a, 0, 0, 0]),
  Buffer.from("WEBPVP8 "),
  Buffer.from("home"),
]);
const WEBP_NEXT = Buffer.concat([WEBP.subarray(0, 20), Buffer.from("next")]);
const BLOCKS = [
  { path: "block-0", rect: { x: 0, y: 24, width: 400, height: 96 } },
];

const CONTENT = { x: 256, y: 64, width: 1024, height: 836 };

const dataUrl = (bytes: Buffer, type = "image/webp") =>
  `data:${type};base64,${bytes.toString("base64")}`;

interface CaptureBody {
  scheme?: string;
  key: string;
  height?: number;
  blocks?: unknown[];
  content?: object;
  image?: string;
}

const capture = (overrides: Partial<CaptureBody> = {}): CaptureBody => ({
  scheme: "light",
  key: "k1",
  height: 900,
  blocks: BLOCKS,
  content: CONTENT,
  image: dataUrl(WEBP),
  ...overrides,
});

const viewSchema = z.object({
  key: z.string(),
  height: z.number().optional(),
  blocks: z.array(z.unknown()).optional(),
  content: z.unknown().optional(),
  src: z.string(),
});

/** The answer's shape for a capture of `key` taken in the light scheme, drawn as `bytes`. */
const lightView = (key: string, bytes: Buffer) => ({
  light: {
    key,
    height: 900,
    blocks: BLOCKS,
    content: CONTENT,
    src: dataUrl(bytes),
  },
});

const listedSchema = z.record(
  z.string(),
  z.object({ light: viewSchema.optional(), dark: viewSchema.optional() }),
);

/** The owner check of the mockup routes, as a property so a test can wrap it. */
interface OwnerCheck {
  assertOwner: () => Promise<void>;
}

/** How many times the mockup routes asked who the caller is while `run` ran. */
async function ownerChecksDuring(run: () => Promise<void>): Promise<number> {
  const check: OwnerCheck = MockupOwnerController.prototype;
  const original = check.assertOwner;
  let asked = 0;
  check.assertOwner = function (this: MockupOwnerController) {
    asked += 1;
    return original.call(this);
  };
  try {
    await run();
  } finally {
    check.assertOwner = original;
  }
  return asked;
}

describe("[unit] mockup routes: the captures of the pages", () => {
  const served = serveMockupRoutes(spec("home", "orders"));

  const put = (page: string, body: CaptureBody, client = served().owner) =>
    client.put(`${BASE}/${page}`, body, { validateStatus: () => true });
  const get = (headers: Record<string, string> = {}) =>
    served().owner.get(BASE, { headers, validateStatus: () => true });
  const tag = async () => String((await get()).headers.etag);
  const cacheFolder = () =>
    join(
      served().dir,
      "node_modules",
      ".cache",
      "dms",
      "mockup-captures",
      "desk",
    );

  it("answers an empty record, with a tag, while no page was captured (fails when a mockup with no capture answers 404 or no tag, which its first revalidation needs)", async () => {
    const answer = await get();

    expect(answer.status).to.equal(200);
    expect(answer.data).to.deep.equal({});
    expect(answer.headers.etag).to.match(/^"[0-9a-f]{40}"$/);
    expect(answer.headers["cache-control"]).to.equal("private, no-cache");
  });

  it("serves a kept capture back with its key, height, blocks, content and image, in one response with the other pages' (fails when the answer drops a field, or needs a request per page)", async () => {
    expect((await put("home", capture())).status).to.equal(200);
    expect(
      (await put("orders", capture({ key: "k2", image: dataUrl(WEBP_NEXT) })))
        .status,
    ).to.equal(200);

    const answer = await get();

    expect(listedSchema.parse(answer.data)).to.deep.equal({
      home: lightView("k1", WEBP),
      orders: lightView("k2", WEBP_NEXT),
    });
  });

  it("answers 304 with no body to a matching tag, and a new tag once a capture changed (fails when the tag does not cover every capture, or a revalidation re-sends the body)", async () => {
    const first = await tag();

    const same = await get({ "If-None-Match": first });
    const listed = await get({ "If-None-Match": `W/"other", ${first}` });
    await put("home", capture({ key: "k3" }));
    const changed = await get({ "If-None-Match": first });

    expect([same.status, listed.status]).to.deep.equal([304, 304]);
    expect(same.data).to.equal("");
    expect(same.headers.etag).to.equal(first);
    expect(changed.status).to.equal(200);
    expect(changed.headers.etag).to.not.equal(first);
  });

  it("keeps a capture written twice as one, and the tag as it was (fails when an identical write adds a copy or moves the tag)", async () => {
    const before = await tag();
    const files = await readdir(cacheFolder());

    await put("home", capture({ key: "k3" }));
    await put("home", capture({ key: "k3" }));

    expect(await tag()).to.equal(before);
    expect(await readdir(cacheFolder())).to.deep.equal(files);
  });

  it("replaces the capture of a page when it is captured again for another key (fails when the first capture is kept, or a second one is stored beside it)", async () => {
    await put("home", capture({ key: "k4", image: dataUrl(WEBP_NEXT) }));

    const answer = listedSchema.parse((await get()).data);

    expect(answer.home?.light?.key).to.equal("k4");
    expect(answer.home?.light?.src).to.equal(dataUrl(WEBP_NEXT));
  });

  it("keeps the images in the project's dependency cache, and none beside the spec, which is committed (fails when an image is written into the mockup's own folder)", async () => {
    const files = (await readdir(cacheFolder())).sort();

    expect(files.filter((file) => file.endsWith(".json"))).to.deep.equal([
      "home.light.json",
      "orders.light.json",
    ]);
    expect(files.filter((file) => file.endsWith(".img"))).to.have.length(2);
    expect(files.every((file) => /^(home|orders)\./.test(file))).to.equal(true);
    expect(await readdir(join(served().dir, "mockups", "desk"))).to.deep.equal([
      "spec.json",
    ]);
  });

  it("asks who the caller is once per request, however many pages it covers (fails when the owner is checked per page)", async () => {
    const read = await ownerChecksDuring(async () => {
      await get();
    });
    const written = await ownerChecksDuring(async () => {
      await put("orders", capture({ key: "k5" }));
    });

    expect([read, written]).to.deep.equal([1, 1]);
  });

  it("serves no capture of a page the spec dropped, and does not bring it back when the page returns (fails when a stored capture outlives its page)", async () => {
    const specFile = join(served().dir, "mockups", "desk", "spec.json");

    await writeFile(specFile, spec("home"));
    const dropped = listedSchema.parse((await get()).data);
    await writeFile(specFile, spec("home", "orders"));
    const returned = listedSchema.parse((await get()).data);

    expect(Object.keys(dropped)).to.deep.equal(["home"]);
    expect(Object.keys(returned)).to.deep.equal(["home"]);
    expect(
      (await readdir(cacheFolder())).filter((file) =>
        file.startsWith("orders."),
      ),
    ).to.deep.equal([]);
  });

  it("drops no capture while the spec is not JSON, as a spec being rewritten is, and takes none (fails when an unreadable spec empties the cache)", async () => {
    const specFile = join(served().dir, "mockups", "desk", "spec.json");
    const before = await tag();

    await writeFile(specFile, '{ "pages": [');
    const read = await get();
    const written = await put("home", capture({ key: "k6" }));
    await writeFile(specFile, spec("home", "orders"));

    expect(Object.keys(listedSchema.parse(read.data))).to.deep.equal(["home"]);
    expect(read.headers.etag).to.equal(before);
    expect(written.status).to.equal(404);
    expect(
      (await readdir(cacheFolder())).some(
        (file) => file.startsWith("home.") && file.endsWith(".img"),
      ),
    ).to.equal(true);
  });
});

describe("[unit] mockup routes: what the captures refuse", () => {
  const served = serveMockupRoutes(spec("home"));
  const anonymous = createClient();
  let member: AxiosInstance;

  before(async () => {
    member = authorizedClient((await registerUser()).accessToken);
  });

  const put = (page: string, body: CaptureBody, client = served().owner) =>
    client.put(`${BASE}/${page}`, body, { validateStatus: () => true });
  const tag = async () =>
    String(
      (await served().owner.get(BASE, { validateStatus: () => true })).headers
        .etag,
    );

  it("refuses a caller that is not the owner, and keeps nothing of their write (fails when a route skips the owner check, or writes before it)", async () => {
    const before = await tag();

    const answers = await Promise.all([
      put("home", capture({ key: "intruder" }), anonymous),
      put("home", capture({ key: "intruder" }), member),
      anonymous.get(BASE, { validateStatus: () => true }),
      member.get(BASE, { validateStatus: () => true }),
    ]);

    expect(answers.map(({ status }) => status)).to.deep.equal([
      401, 403, 401, 403,
    ]);
    expect(await tag()).to.equal(before);
  });

  it("refuses what is not a capture: a key out of its alphabet, a type that is no image, bytes that are not that image, an image over the size cap, a missing field (fails when the body is stored unchecked)", async () => {
    const before = await tag();
    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>");
    const big = Buffer.concat([WEBP, Buffer.alloc(4 * 1024 * 1024)]);

    const answers = await Promise.all([
      put("home", capture({ key: "../etc" })),
      put("home", capture({ scheme: "sepia" })),
      put("home", capture({ scheme: undefined })),
      put("home", capture({ image: dataUrl(svg, "image/svg+xml") })),
      put("home", capture({ image: dataUrl(svg) })),
      put("home", capture({ image: "not a data url" })),
      put("home", capture({ image: dataUrl(big) })),
      put("home", capture({ blocks: [{ path: "x" }] })),
      put("home", { key: "k9" }),
    ]);

    expect(answers.map(({ status }) => status)).to.deep.equal(
      Array.from({ length: 9 }, () => 400),
    );
    expect(await tag()).to.equal(before);
  });

  it("answers 404 for a page the mockup does not have, and for a mockup that does not exist (fails when a capture of a page the spec lacks is stored, or a missing mockup answers an empty record)", async () => {
    const answers = await Promise.all([
      put("ghost", capture()),
      served().owner.put(`${MOCKUP_API}/nowhere/captures/home`, capture(), {
        validateStatus: () => true,
      }),
      served().owner.get(`${MOCKUP_API}/nowhere/captures`, {
        validateStatus: () => true,
      }),
    ]);

    expect(answers.map(({ status }) => status)).to.deep.equal([404, 404, 404]);
  });
});

describe("[unit] mockup routes: the captures of a mockup that is deleted or renamed", () => {
  const served = serveMockupRoutes(spec("home"));
  const cacheOf = (name: string) =>
    join(
      served().dir,
      "node_modules",
      ".cache",
      "dms",
      "mockup-captures",
      name,
    );
  const hasFolder = (path: string) =>
    readdir(path).then(
      () => true,
      () => false,
    );

  async function create(name: string): Promise<void> {
    const folder = join(served().dir, "mockups", name);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "spec.json"), spec("home"));
    const kept = await served().owner.put(
      `${MOCKUP_API}/${name}/captures/home`,
      capture(),
      { validateStatus: () => true },
    );
    expect(kept.status).to.equal(200);
  }

  const listed = async (name: string) =>
    listedSchema.parse(
      (await served().owner.get(`${MOCKUP_API}/${name}/captures`)).data,
    );

  it("drops the captures of a mockup that is deleted, from disk and from memory, so one made under its name starts with none (fails when a deleted mockup's images outlive it)", async () => {
    await create("stale");
    expect(await hasFolder(cacheOf("stale"))).to.equal(true);

    const removed = await served().owner.delete(`${MOCKUP_API}/stale`, {
      validateStatus: () => true,
    });
    const folder = join(served().dir, "mockups", "stale");
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "spec.json"), spec("home"));

    expect(removed.status).to.equal(200);
    expect(await hasFolder(cacheOf("stale"))).to.equal(false);
    expect(await listed("stale")).to.deep.equal({});
  });

  it("drops the captures of the name a mockup is renamed from, and keeps nothing under the new one (fails when a renamed mockup leaves its images under its old name)", async () => {
    await create("moved");

    const renamed = await served().owner.patch(
      `${MOCKUP_API}/moved`,
      { name: "moved-on" },
      { validateStatus: () => true },
    );
    const folder = join(served().dir, "mockups", "moved");
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "spec.json"), spec("home"));

    expect(renamed.status).to.equal(200);
    expect(await hasFolder(cacheOf("moved"))).to.equal(false);
    expect(await listed("moved")).to.deep.equal({});
  });

  it("keeps the captures of a mockup whose title alone changes, since its pages are the same (fails when any rename drops them)", async () => {
    await create("titled");

    await served().owner.patch(`${MOCKUP_API}/titled`, { title: "Retitled" });

    expect(Object.keys(await listed("titled"))).to.deep.equal(["home"]);
  });
});

/** Disk operations whose reads of a folder are refused with `EACCES` until `recover`, as a failing disk does on any platform. */
function unreadableOnce() {
  let isUnreadable = true;
  const files: CaptureFiles = {
    write: writeAtomically,
    remove: (path) => rm(path, { force: true, recursive: true }),
    list: (path) =>
      isUnreadable
        ? Promise.reject(Object.assign(new Error("denied"), { code: "EACCES" }))
        : readdir(path),
  };
  return {
    files,
    recover: () => {
      isUnreadable = false;
    },
  };
}

describe("[unit] page capture store", () => {
  const DESK = parseMockupName("desk");
  const HOME = new Set(["home"]);
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-page-captures-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  function desk() {
    if (!DESK) throw new Error("desk is not a mockup name");
    return DESK;
  }

  function parsed(overrides: Partial<CaptureBody> = {}) {
    const made = parsePageCapture(capture(overrides));
    if (!made) throw new Error("the fixture is not a capture");
    return made;
  }

  const folder = () => join(root, "desk");
  const imagesOf = async () =>
    (await readdir(folder())).filter((file) => file.endsWith(".img"));

  it("serves from disk what an earlier store kept, as the server restarts (fails when captures live in memory alone)", async () => {
    const first = new PageCaptureStore(root);
    await first.put(desk(), "home", parsed());

    const before = await first.view(desk(), HOME);
    const after = await new PageCaptureStore(root).view(desk(), HOME);

    expect(after).to.deep.equal(before);
    expect(after.json).to.include(`"home":`);
  });

  it("leaves out a capture whose image file is gone, and answers an empty record (fails when a record without its image is served)", async () => {
    await new PageCaptureStore(root).put(desk(), "home", parsed());
    const [image] = await imagesOf();
    await rm(join(folder(), String(image)));

    const answer = await new PageCaptureStore(root).view(desk(), HOME);

    expect(answer.json).to.equal("{}");
  });

  it("serves the previous capture whole after a write that stopped between its image and its record, and sweeps the image it left (fails when the image is replaced before the record is written)", async () => {
    await new PageCaptureStore(root).put(desk(), "home", parsed());
    const stopsAtRecord: CaptureFiles = {
      write: async (path, content) => {
        if (path.endsWith(".json")) throw new Error("the process stopped");
        await writeAtomically(path, content);
      },
      remove: (path) => rm(path, { force: true, recursive: true }),
      list: readdir,
    };
    let isStopped = false;
    try {
      await new PageCaptureStore(root, stopsAtRecord).put(
        desk(),
        "home",
        parsed({ key: "k2", image: dataUrl(WEBP_NEXT) }),
      );
    } catch {
      isStopped = true;
    }

    const restarted = await new PageCaptureStore(root).view(desk(), HOME);

    expect(isStopped).to.equal(true);
    expect(JSON.parse(restarted.json)).to.deep.equal({
      home: lightView("k1", WEBP),
    });
    expect(await imagesOf()).to.have.length(1);
  });

  it("reads the folder again after a read that failed, so one disk error does not break the mockup's captures until the server restarts (fails when a rejected load is kept)", async () => {
    const disk = unreadableOnce();
    const store = new PageCaptureStore(root, disk.files);
    let hasFailed = false;
    try {
      await store.view(desk(), HOME);
    } catch {
      hasFailed = true;
    }

    disk.recover();
    await store.put(desk(), "home", parsed());
    const answer = await store.view(desk(), HOME);

    expect(hasFailed).to.equal(true);
    expect(
      Object.keys(listedSchema.parse(JSON.parse(answer.json))),
    ).to.deep.equal(["home"]);
  });

  it("answers from what it holds when a file it drops or replaces cannot be removed (fails when a refused removal fails the read or the write)", async () => {
    const refusing: CaptureFiles = {
      write: writeAtomically,
      remove: async () => {
        throw Object.assign(new Error("denied"), { code: "EACCES" });
      },
      list: readdir,
    };
    const store = new PageCaptureStore(root, refusing);
    await store.put(desk(), "home", parsed());
    await store.put(
      desk(),
      "orders",
      parsed({ key: "k2", image: dataUrl(WEBP_NEXT) }),
    );

    await store.put(
      desk(),
      "home",
      parsed({ key: "k3", image: dataUrl(WEBP_NEXT) }),
    );
    const answer = await store.view(desk(), HOME);

    expect(JSON.parse(answer.json)).to.deep.equal({
      home: lightView("k3", WEBP_NEXT),
    });
  });

  it("leaves out a capture whose image is not the one its record names, as a torn write leaves it, though it is a WEBP (fails when only the image's signature is checked)", async () => {
    await new PageCaptureStore(root).put(desk(), "home", parsed());
    const [image] = await imagesOf();
    await writeFile(join(folder(), String(image)), WEBP_NEXT);

    const answer = await new PageCaptureStore(root).view(desk(), HOME);

    expect(answer.json).to.equal("{}");
  });
});
