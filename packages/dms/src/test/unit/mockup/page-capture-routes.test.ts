import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { MockupOwnerController, parseMockupName } from "../../../mockup";
import {
  PageCaptureStore,
  parsePageCapture,
} from "../../../mockup/page-captures";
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

const dataUrl = (bytes: Buffer, type = "image/webp") =>
  `data:${type};base64,${bytes.toString("base64")}`;

interface CaptureBody {
  key: string;
  height?: number;
  blocks?: unknown[];
  image?: string;
}

const capture = (overrides: Partial<CaptureBody> = {}): CaptureBody => ({
  key: "k1",
  height: 900,
  blocks: BLOCKS,
  image: dataUrl(WEBP),
  ...overrides,
});

const listedSchema = z.record(
  z.string(),
  z.object({
    key: z.string(),
    height: z.number().optional(),
    blocks: z.array(z.unknown()).optional(),
    src: z.string(),
  }),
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

  it("answers an empty record, with a tag, while no page was captured", async () => {
    const answer = await get();

    expect(answer.status).to.equal(200);
    expect(answer.data).to.deep.equal({});
    expect(answer.headers.etag).to.match(/^"[0-9a-f]{40}"$/);
    expect(answer.headers["cache-control"]).to.equal("private, no-cache");
  });

  it("serves a kept capture back with its key, height, blocks and image, in one response with the other pages' (fails when the answer drops a field, or needs a request per page)", async () => {
    expect((await put("home", capture())).status).to.equal(200);
    expect(
      (await put("orders", capture({ key: "k2", image: dataUrl(WEBP_NEXT) })))
        .status,
    ).to.equal(200);

    const answer = await get();

    expect(listedSchema.parse(answer.data)).to.deep.equal({
      home: { key: "k1", height: 900, blocks: BLOCKS, src: dataUrl(WEBP) },
      orders: {
        key: "k2",
        height: 900,
        blocks: BLOCKS,
        src: dataUrl(WEBP_NEXT),
      },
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

  it("replaces the capture of a page when it is captured again for another key", async () => {
    await put("home", capture({ key: "k4", image: dataUrl(WEBP_NEXT) }));

    const answer = listedSchema.parse((await get()).data);

    expect(answer.home?.key).to.equal("k4");
    expect(answer.home?.src).to.equal(dataUrl(WEBP_NEXT));
  });

  it("keeps the images in the project's dependency cache, and none beside the spec, which is committed", async () => {
    expect((await readdir(cacheFolder())).sort()).to.deep.equal([
      "home.img",
      "home.json",
      "orders.img",
      "orders.json",
    ]);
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
    expect(await readdir(cacheFolder())).to.not.include("orders.img");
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
    expect(await readdir(cacheFolder())).to.include("home.img");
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

  it("refuses a caller that is not the owner, and keeps nothing of their write", async () => {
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
      put("home", capture({ image: dataUrl(svg, "image/svg+xml") })),
      put("home", capture({ image: dataUrl(svg) })),
      put("home", capture({ image: "not a data url" })),
      put("home", capture({ image: dataUrl(big) })),
      put("home", capture({ blocks: [{ path: "x" }] })),
      put("home", { key: "k9" }),
    ]);

    expect(answers.map(({ status }) => status)).to.deep.equal(
      Array.from({ length: 7 }, () => 400),
    );
    expect(await tag()).to.equal(before);
  });

  it("answers 404 for a page the mockup does not have, and for a mockup that does not exist", async () => {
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

describe("[unit] page capture store", () => {
  const DESK = parseMockupName("desk");
  let root: string;

  before(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-page-captures-"));
  });

  after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("serves from disk what an earlier store kept, as the server restarts (fails when captures live in memory alone)", async () => {
    const parsed = parsePageCapture(capture());
    if (!parsed || !DESK) throw new Error("the fixture is not a capture");
    const first = new PageCaptureStore(root);
    await first.put(DESK, "home", parsed);
    const pages = new Set(["home"]);

    const before = await first.view(DESK, pages);
    const after = await new PageCaptureStore(root).view(DESK, pages);

    expect(after).to.deep.equal(before);
    expect(after.json).to.include(`"home":`);
  });

  it("leaves out a capture whose image file is gone", async () => {
    if (!DESK) throw new Error("desk is not a mockup name");
    const store = new PageCaptureStore(root);
    await rm(join(root, "desk", "home.img"));

    expect((await store.view(DESK, new Set(["home"]))).json).to.equal("{}");
  });
});
