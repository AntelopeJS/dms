import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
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

describe("[unit] mockup routes: the image of the first page", () => {
  const served = serveMockupRoutes(JSON.stringify(SPEC));

  async function put(body: Buffer, page = "home", type = "image/webp") {
    return served().owner.put(`${BASE}/capture?page=${page}`, body, {
      headers: { "Content-Type": type },
      validateStatus: () => true,
    });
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
      .filter((file) => file.startsWith("capture"))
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
      owner.put(`${MOCKUP_API}/ghost/capture?page=home`, WEBP, {
        headers: { "Content-Type": "image/webp" },
        validateStatus: () => true,
      }),
      owner.get(`${MOCKUP_API}/ghost/capture`, { validateStatus: () => true }),
    ]);

    expect(answers.map(({ status }) => status)).to.deep.equal([404, 404]);
  });
});
