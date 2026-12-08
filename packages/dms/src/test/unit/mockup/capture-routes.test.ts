import { readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import type { DesignOperations } from "../../../mockup";
import { ENGINE_DESIGN } from "../../helpers/design-engine";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";

const BASE = `${MOCKUP_API}/desk`;

const SPEC = {
  version: 1,
  title: "Desk",
  pages: [
    { id: "home", title: "Home", tree: [{ type: "KpiCard", options: {} }] },
    { id: "orders", title: "Orders", tree: [{ type: "KpiCard", options: {} }] },
  ],
};

const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x1a, 0, 0, 0]),
  Buffer.from("WEBPVP8 "),
  Buffer.from("first"),
]);
const WEBP_NEXT = Buffer.concat([WEBP.subarray(0, 20), Buffer.from("second")]);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("png"),
]);

const listSchema = z.object({
  results: z.array(
    z.object({ name: z.string(), capturedAt: z.string().optional() }),
  ),
});
const uploadedSchema = z.object({ capturedAt: z.string() });
const stateSchema = z.object({ firstPageDrawing: z.string().optional() });

/** The design routes, with a design whose fingerprint a test sets. */
function designNamed(fingerprint: { now: string }): DesignOperations {
  return {
    ...ENGINE_DESIGN,
    fingerprint: async () => fingerprint.now,
  };
}

describe("[unit] mockup routes: the image of the first page", () => {
  const design = { now: "design-1" };
  const served = serveMockupRoutes(
    JSON.stringify(SPEC),
    undefined,
    undefined,
    designNamed(design),
  );

  async function drawing(): Promise<string> {
    const state = await served().owner.get(BASE);
    return String(stateSchema.parse(state.data).firstPageDrawing);
  }

  async function put(body: Buffer, page = "home", type = "image/webp") {
    return served().owner.put(
      `${BASE}/capture?page=${page}&drawing=${await drawing()}&design=${design.now}`,
      body,
      { headers: { "Content-Type": type }, validateStatus: () => true },
    );
  }

  async function get() {
    return served().owner.get(`${BASE}/capture`, {
      responseType: "arraybuffer",
      validateStatus: () => true,
    });
  }

  async function capturedAt(): Promise<string | undefined> {
    const listed = await served().owner.get(MOCKUP_API);
    return listSchema.parse(listed.data).results[0]?.capturedAt;
  }

  async function files(): Promise<string[]> {
    return (await readdir(join(served().dir, "mockups", "desk")))
      .filter((file) => /^capture\.(webp|png)$/.test(file))
      .sort();
  }

  it("lists no capturedAt and answers 404 while the mockup has no image, so its card shows the placeholder", async () => {
    expect(await capturedAt()).to.equal(undefined);
    expect((await get()).status).to.equal(404);
  });

  it("serves the WebP kept for the first page and lists when it was kept", async () => {
    const stored = await put(WEBP);

    expect(stored.status).to.equal(200);
    const { capturedAt: at } = uploadedSchema.parse(stored.data);
    const read = await get();
    expect(read.status).to.equal(200);
    expect(read.headers["content-type"]).to.equal("image/webp");
    expect(Buffer.from(read.data).equals(WEBP)).to.equal(true);
    expect(await capturedAt()).to.equal(at);
  });

  it("replaces the bytes and moves capturedAt when the page is captured again", async () => {
    const before = await capturedAt();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect((await put(WEBP_NEXT)).status).to.equal(200);

    expect(Buffer.from((await get()).data).equals(WEBP_NEXT)).to.equal(true);
    expect(await capturedAt()).to.not.equal(before);
    expect(await files()).to.deep.equal(["capture.webp"]);
  });

  it("keeps only capture.png when a PNG follows a WebP", async () => {
    expect((await put(PNG, "home", "image/png")).status).to.equal(200);

    expect(await files()).to.deep.equal(["capture.png"]);
    const read = await get();
    expect(read.headers["content-type"]).to.equal("image/png");
    expect(Buffer.from(read.data).equals(PNG)).to.equal(true);
  });

  it("refuses an image of a page that is not the first, and bytes that are no image, and writes nothing", async () => {
    const before = await capturedAt();

    const other = await put(WEBP_NEXT, "orders");
    const text = await put(Buffer.from("<svg></svg>"), "home", "image/webp");
    const mislabelled = await put(Buffer.from("not an image"), "home");
    const unnamed = await served().owner.put(`${BASE}/capture`, WEBP, {
      headers: { "Content-Type": "image/webp" },
      validateStatus: () => true,
    });

    expect(
      [other, text, mislabelled, unnamed].map((r) => r.status),
    ).to.deep.equal([409, 400, 400, 400]);
    expect(await capturedAt()).to.equal(before);
    expect(await files()).to.deep.equal(["capture.png"]);
  });

  it("answers 404 for a mockup that does not exist", async () => {
    const { owner } = served();

    const answers = await Promise.all([
      owner.put(
        `${MOCKUP_API}/ghost/capture?page=home&drawing=none&design=none`,
        WEBP,
        {
          headers: { "Content-Type": "image/webp" },
          validateStatus: () => true,
        },
      ),
      owner.get(`${MOCKUP_API}/ghost/capture`, { validateStatus: () => true }),
    ]);

    expect(answers.map(({ status }) => status)).to.deep.equal([404, 404]);
  });

  it("refuses an image sent without the drawing it shows, or without the design it was drawn with, and writes nothing new (fails when either query is optional)", async () => {
    const before = await capturedAt();
    const sent = (query: string) =>
      served().owner.put(`${BASE}/capture?${query}`, WEBP, {
        headers: { "Content-Type": "image/webp" },
        validateStatus: () => true,
      });

    const undrawn = await sent("page=home");
    const undesigned = await sent(`page=home&drawing=${await drawing()}`);

    expect([undrawn.status, undesigned.status]).to.deep.equal([400, 400]);
    expect(await capturedAt()).to.equal(before);
  });
});

describe("[unit] mockup routes: the image once the spec or the design changes", () => {
  const design = { now: "design-1" };
  const served = serveMockupRoutes(
    JSON.stringify(SPEC),
    undefined,
    undefined,
    designNamed(design),
  );
  const specFile = () => join(served().dir, "mockups", "desk", "spec.json");

  async function rewrite(spec: typeof SPEC) {
    await writeFile(specFile(), JSON.stringify(spec));
  }

  async function drawing(): Promise<string> {
    const state = await served().owner.get(BASE);
    return String(stateSchema.parse(state.data).firstPageDrawing);
  }

  async function upload(page = "home", shows?: string, drawnWith = design.now) {
    return served().owner.put(
      `${BASE}/capture?page=${page}&drawing=${shows ?? (await drawing())}&design=${drawnWith}`,
      WEBP,
      { headers: { "Content-Type": "image/webp" }, validateStatus: () => true },
    );
  }

  async function capturedAt(): Promise<string | undefined> {
    const listed = await served().owner.get(MOCKUP_API);
    return listSchema.parse(listed.data).results[0]?.capturedAt;
  }

  async function files(): Promise<string[]> {
    return (await readdir(join(served().dir, "mockups", "desk")))
      .filter((file) => /^capture\.(webp|png)$/.test(file))
      .sort();
  }

  const [home, orders] = SPEC.pages;
  const editedHome = {
    ...home,
    tree: [{ type: "KpiCard", options: { title: "Rewritten" } }],
  };

  beforeEach(async () => {
    design.now = "design-1";
    await rewrite(SPEC);
    const folder = join(served().dir, "mockups", "desk");
    await Promise.all(
      (await readdir(folder))
        .filter((file) => file.startsWith("capture"))
        .map((file) => rm(join(folder, file))),
    );
  });

  it("lists no capturedAt once the first page is rewritten, so its card shows the placeholder (fails when the image outlives an edit of the page it shows)", async () => {
    expect((await upload()).status).to.equal(200);
    expect(await capturedAt()).to.be.a("string");

    await rewrite({ ...SPEC, pages: [editedHome, orders] });

    expect(await capturedAt()).to.equal(undefined);
  });

  it("lists no capturedAt once a reorder makes another page first, and lists it again when the first page returns (fails when the image outlives a reorder, or is deleted by it)", async () => {
    expect((await upload()).status).to.equal(200);
    const kept = await capturedAt();

    await rewrite({ ...SPEC, pages: [orders, home] });
    expect(await capturedAt()).to.equal(undefined);

    await rewrite(SPEC);
    expect(await capturedAt()).to.equal(kept);
  });

  it("keeps listing capturedAt when only another page changes (fails when the image is tied to the whole spec)", async () => {
    expect((await upload()).status).to.equal(200);
    const kept = await capturedAt();

    await rewrite({
      ...SPEC,
      title: "Renamed",
      pages: [home, { ...orders, title: "Sales" }],
    });

    expect(await capturedAt()).to.equal(kept);
  });

  it("lists no capturedAt for an image no upload recorded, as one written before the record existed (fails when a missing record counts as a match)", async () => {
    await writeFile(
      join(served().dir, "mockups", "desk", "capture.webp"),
      WEBP,
    );

    expect(await capturedAt()).to.equal(undefined);
  });

  it("refuses an image drawn from a spec an edit has since replaced, and writes nothing (fails when the upload stamps the new spec on the old image)", async () => {
    const drawn = await drawing();
    await rewrite({ ...SPEC, pages: [editedHome, orders] });

    const late = await upload("home", drawn);

    expect(late.status).to.equal(409);
    expect(await files()).to.deep.equal([]);
    expect(await capturedAt()).to.equal(undefined);
  });

  it("lists no capturedAt once the design changes, lists it again when the design returns, and refuses an image drawn with the design before (fails when the card outlives a change to the colours it shows)", async () => {
    expect((await upload()).status).to.equal(200);
    const kept = await capturedAt();

    design.now = "design-2";
    expect(await capturedAt()).to.equal(undefined);
    const late = await upload("home", undefined, "design-1");
    expect(late.status).to.equal(409);

    design.now = "design-1";
    expect(await capturedAt()).to.equal(kept);

    design.now = "design-2";
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await upload()).status).to.equal(200);
    expect(await capturedAt())
      .to.be.a("string")
      .and.not.equal(kept);
  });
});
