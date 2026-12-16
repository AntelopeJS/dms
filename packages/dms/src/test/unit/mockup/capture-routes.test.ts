import { readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import {
  BASE,
  captureClient,
  PNG,
  refusalSchema,
  serveCaptures,
  uploadedSchema,
  WEBP,
  WEBP_NEXT,
} from "../../helpers/mockup-capture";
import { MOCKUP_API } from "../../helpers/mockup-routes";

describe("[unit] mockup routes: the images of the first page", () => {
  const running = { design: "design-1", dms: "1.0.0" };
  const served = serveCaptures(running);
  const { drawing, put, get, listed, files, record } = captureClient(
    served,
    running,
  );

  it("lists no card image and answers 404 while the mockup has none, so its card shows the placeholder", async () => {
    expect(await listed("light")).to.equal(undefined);
    expect(await listed("dark")).to.equal(undefined);
    expect((await get("light")).status).to.equal(404);
    expect((await get("dark")).status).to.equal(404);
  });

  it("keeps one image per scheme: a light upload leaves the dark image absent (fails when a scheme's upload answers for both)", async () => {
    const stored = await put(WEBP);

    expect(stored.status).to.equal(200);
    const { capturedAt: at } = uploadedSchema.parse(stored.data);
    const read = await get("light");
    expect(read.status).to.equal(200);
    expect(read.headers["content-type"]).to.equal("image/webp");
    expect(Buffer.from(read.data).equals(WEBP)).to.equal(true);
    expect(await listed("light")).to.deep.equal({
      capturedAt: at,
      isCurrent: true,
      locale: "en",
    });
    expect(await listed("dark")).to.equal(undefined);
    expect((await get("dark")).status).to.equal(404);
    expect(await files()).to.deep.equal(["capture-light.webp"]);
  });

  it("keeps the dark image beside the light one, each with its own bytes and locale", async () => {
    const dark = await put(PNG, {
      scheme: "dark",
      type: "image/png",
      locale: "fr",
    });
    expect(dark.status).to.equal(200);

    expect(Buffer.from((await get("light")).data).equals(WEBP)).to.equal(true);
    const read = await get("dark");
    expect(read.headers["content-type"]).to.equal("image/png");
    expect(Buffer.from(read.data).equals(PNG)).to.equal(true);
    expect((await listed("light"))?.locale).to.equal("en");
    expect((await listed("dark"))?.locale).to.equal("fr");
    const shows = { page: "home", drawing: await drawing(), dms: "1.0.0" };
    expect(await record()).to.deep.equal({
      format: 2,
      schemes: {
        light: { ...shows, design: "design-1", locale: "en" },
        dark: { ...shows, design: "design-1", locale: "fr" },
      },
    });
  });

  it("replaces the bytes and moves capturedAt when a scheme is captured again, and keeps one format of it", async () => {
    const before = (await listed("light"))?.capturedAt;
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect((await put(WEBP_NEXT)).status).to.equal(200);

    expect(Buffer.from((await get("light")).data).equals(WEBP_NEXT)).to.equal(
      true,
    );
    expect((await listed("light"))?.capturedAt).to.not.equal(before);
    expect((await put(PNG, { type: "image/png" })).status).to.equal(200);
    expect(await files()).to.deep.equal([
      "capture-dark.png",
      "capture-light.png",
    ]);
    expect((await get("light")).headers["content-type"]).to.equal("image/png");
  });
});

describe("[unit] mockup routes: the image uploads and reads that are refused", () => {
  const running = { design: "design-1", dms: "1.0.0" };
  const served = serveCaptures(running);
  const { drawing, put, get, remove, listed, files } = captureClient(
    served,
    running,
  );

  before(async () => {
    expect((await put(WEBP)).status).to.equal(200);
    expect(
      (await put(PNG, { scheme: "dark", type: "image/png" })).status,
    ).to.equal(200);
  });

  it("refuses an image of a page that is not the first, and bytes that are no image, and writes nothing", async () => {
    const before = await listed("light");

    const other = await put(WEBP_NEXT, { page: "orders" });
    const text = await put(Buffer.from("<svg></svg>"));
    const mislabelled = await put(Buffer.from("not an image"));
    const unnamed = await served().owner.put(`${BASE}/capture`, WEBP, {
      headers: { "Content-Type": "image/webp" },
      validateStatus: () => true,
    });

    expect(
      [other, text, mislabelled, unnamed].map((r) => r.status),
    ).to.deep.equal([409, 400, 400, 400]);
    expect(await listed("light")).to.deep.equal(before);
    expect(await files()).to.deep.equal([
      "capture-dark.png",
      "capture-light.webp",
    ]);
  });

  it("refuses an upload with no scheme, an unknown one, or no locale, naming what is missing, and writes nothing (fails when either is optional)", async () => {
    const before = await files();
    const sent = async (extra: Record<string, string>) =>
      served().owner.put(
        `${BASE}/capture?${new URLSearchParams({
          page: "home",
          drawing: await drawing(),
          design: running.design,
          ...extra,
        })}`,
        WEBP,
        {
          headers: { "Content-Type": "image/webp" },
          validateStatus: () => true,
        },
      );

    const answers = await Promise.all([
      sent({ locale: "en" }),
      sent({ locale: "en", scheme: "sepia" }),
      sent({ scheme: "light" }),
      sent({ scheme: "light", locale: "" }),
    ]);

    expect(answers.map((r) => r.status)).to.deep.equal([400, 400, 400, 400]);
    expect(
      answers.map((r) => refusalSchema.parse(r.data).message),
    ).to.deep.equal([
      "$dms.refusals.mockup.capture_scheme_missing",
      "$dms.refusals.mockup.capture_scheme_missing",
      "$dms.refusals.mockup.capture_locale_missing",
      "$dms.refusals.mockup.capture_locale_missing",
    ]);
    expect(await files()).to.deep.equal(before);
  });

  it("answers 400 to a read or a delete with no scheme or an unknown one", async () => {
    const answers = await Promise.all([
      get(null),
      get("sepia"),
      remove(null),
      remove("sepia"),
    ]);

    expect(answers.map(({ status }) => status)).to.deep.equal([
      400, 400, 400, 400,
    ]);
    expect(await files()).to.deep.equal([
      "capture-dark.png",
      "capture-light.webp",
    ]);
  });

  it("answers 404 for a mockup that does not exist", async () => {
    const { owner } = served();

    const answers = await Promise.all([
      owner.put(
        `${MOCKUP_API}/ghost/capture?scheme=light&locale=en&page=home&drawing=none&design=none`,
        WEBP,
        {
          headers: { "Content-Type": "image/webp" },
          validateStatus: () => true,
        },
      ),
      owner.get(`${MOCKUP_API}/ghost/capture?scheme=light`, {
        validateStatus: () => true,
      }),
    ]);

    expect(answers.map(({ status }) => status)).to.deep.equal([404, 404]);
  });

  it("refuses an image sent without the drawing it shows, or without the design it was drawn with, and writes nothing new (fails when either query is optional)", async () => {
    const before = await listed("light");
    const sent = (query: string) =>
      served().owner.put(
        `${BASE}/capture?scheme=light&locale=en&${query}`,
        WEBP,
        {
          headers: { "Content-Type": "image/webp" },
          validateStatus: () => true,
        },
      );

    const undrawn = await sent("page=home");
    const undesigned = await sent(`page=home&drawing=${await drawing()}`);

    expect([undrawn.status, undesigned.status]).to.deep.equal([400, 400]);
    expect(await listed("light")).to.deep.equal(before);
  });
});

describe("[unit] mockup routes: deleting an image and the images of an earlier format", () => {
  const running = { design: "design-1", dms: "1.0.0" };
  const served = serveCaptures(running);
  const { drawing, put, get, remove, listed, files, record } = captureClient(
    served,
    running,
  );
  const folder = () => join(served().dir, "mockups", "desk");

  beforeEach(async () => {
    await Promise.all(
      (await readdir(folder()))
        .filter((file) => file.startsWith("capture"))
        .map((file) => rm(join(folder(), file))),
    );
  });

  it("deletes one scheme's image and its record entry and leaves the other, and a second delete changes nothing (fails when a delete takes both schemes, or errors on an absent image)", async () => {
    await put(WEBP);
    await put(PNG, { scheme: "dark", type: "image/png" });
    const dark = await listed("dark");

    const first = await remove("light");
    const second = await remove("light");

    expect([first.status, first.data]).to.deep.equal([200, { deleted: true }]);
    expect([second.status, second.data]).to.deep.equal([
      200,
      { deleted: true },
    ]);
    expect(await listed("light")).to.equal(undefined);
    expect((await get("light")).status).to.equal(404);
    expect(await listed("dark")).to.deep.equal(dark);
    expect(await files()).to.deep.equal(["capture-dark.png"]);
    expect(Object.keys((await record()).schemes)).to.deep.equal(["dark"]);

    expect((await remove("dark")).status).to.equal(200);
    expect(await files()).to.deep.equal([]);
  });

  it("never lists an image of the format before the schemes, and removes it with the next write (fails when the bare capture.webp is read as a scheme's image)", async () => {
    await writeFile(join(folder(), "capture.webp"), WEBP);
    await writeFile(join(folder(), "capture.png"), PNG);
    await writeFile(
      join(folder(), "capture.json"),
      JSON.stringify({
        page: "home",
        drawing: await drawing(),
        design: "design-1",
      }),
    );

    expect(await listed("light")).to.equal(undefined);
    expect(await listed("dark")).to.equal(undefined);
    expect((await get("light")).status).to.equal(404);

    expect((await put(WEBP)).status).to.equal(200);

    expect(await files()).to.deep.equal(["capture-light.webp"]);
    expect((await listed("light"))?.isCurrent).to.equal(true);
    expect(await listed("dark")).to.equal(undefined);
  });

  it("removes the images of the format before the schemes with a delete too", async () => {
    await writeFile(join(folder(), "capture.webp"), WEBP);

    expect((await remove("dark")).status).to.equal(200);

    expect(await files()).to.deep.equal([]);
  });

  it("lists an image a record of another format vouches for as stale, with no locale", async () => {
    await writeFile(join(folder(), "capture-light.webp"), WEBP);
    await writeFile(
      join(folder(), "capture.json"),
      JSON.stringify({
        format: 1,
        schemes: {
          light: {
            page: "home",
            drawing: await drawing(),
            design: "design-1",
            dms: "1.0.0",
            locale: "en",
          },
        },
      }),
    );

    expect(await listed("light")).to.deep.include({ isCurrent: false });
    expect(await listed("light")).to.not.have.property("locale");
  });
});

describe("[unit] mockup routes: the images once the DMS version changes", () => {
  const running = { design: "design-1", dms: "1.0.0" };
  const served = serveCaptures(running);
  const { put, listed, remove } = captureClient(served, running);

  beforeEach(async () => {
    running.dms = "1.0.0";
    await remove("light");
    await remove("dark");
  });

  it("a DMS version bump marks the card image stale, and the old version marks it current again (fails when the DMS version is left out of the key)", async () => {
    expect((await put(WEBP)).status).to.equal(200);
    const kept = await listed("light");
    expect(kept?.isCurrent).to.equal(true);

    running.dms = "1.1.0";
    const bumped = await listed("light");
    expect(bumped?.isCurrent).to.equal(false);
    expect(bumped?.capturedAt).to.equal(kept?.capturedAt);

    running.dms = "1.0.0";
    expect((await listed("light"))?.isCurrent).to.equal(true);
  });

  it("stamps the version running when the image is uploaded, so a redraw after the bump is current", async () => {
    expect((await put(WEBP)).status).to.equal(200);

    running.dms = "1.1.0";
    expect((await listed("light"))?.isCurrent).to.equal(false);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await put(WEBP_NEXT)).status).to.equal(200);

    expect((await listed("light"))?.isCurrent).to.equal(true);
  });

  it("judges each scheme on its own: a redraw of the light image leaves the dark one stale", async () => {
    expect((await put(WEBP)).status).to.equal(200);
    expect((await put(WEBP, { scheme: "dark" })).status).to.equal(200);

    running.dms = "1.1.0";
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await put(WEBP_NEXT)).status).to.equal(200);

    expect((await listed("light"))?.isCurrent).to.equal(true);
    expect((await listed("dark"))?.isCurrent).to.equal(false);
  });
});
