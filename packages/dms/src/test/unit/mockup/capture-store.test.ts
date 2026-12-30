import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import {
  cardImages,
  deleteCapture,
  mockupNameSchema,
  readCapture,
  writeCapture,
} from "../../../mockup";
import { PNG, WEBP, WEBP_NEXT } from "../../helpers/mockup-capture";

const DESK = mockupNameSchema.parse("desk");

const NOW = {
  drawn: { page: "home", drawing: "draw-1" },
  design: "design-1",
  dms: "1.0.0",
};

const SHOWN = {
  page: "home",
  drawing: "draw-1",
  design: "design-1",
  dms: "1.0.0",
  locale: "en",
};

describe("[unit] mockup card captures: multi-scheme store", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "dms-capture-store-"));
    await mkdir(join(dir, DESK), { recursive: true });
  });

  afterEach(() => rm(dir, { recursive: true, force: true }));

  const files = async () => (await readdir(join(dir, DESK))).sort();

  it("writes, reads, switches format, and deletes light and dark card images independently (fails when a scheme overwrites or deletes the other, or leaves stale format files)", async () => {
    expect(
      await writeCapture(
        dir,
        DESK,
        "light",
        Buffer.from("not-an-image"),
        SHOWN,
      ),
    ).to.equal(false);
    expect(await files()).to.deep.equal([]);

    expect(await writeCapture(dir, DESK, "light", WEBP, SHOWN)).to.equal(true);
    expect(
      await writeCapture(dir, DESK, "dark", PNG, { ...SHOWN, locale: "fr" }),
    ).to.equal(true);

    const light = await readCapture(dir, DESK, "light");
    const dark = await readCapture(dir, DESK, "dark");
    expect(light?.contentType).to.equal("image/webp");
    expect(light?.bytes.equals(WEBP)).to.equal(true);
    expect(dark?.contentType).to.equal("image/png");
    expect(dark?.bytes.equals(PNG)).to.equal(true);

    const listed = await cardImages(dir, DESK, NOW);
    expect(listed.light).to.deep.include({ isCurrent: true, locale: "en" });
    expect(listed.dark).to.deep.include({ isCurrent: true, locale: "fr" });

    expect(await writeCapture(dir, DESK, "light", PNG, SHOWN)).to.equal(true);
    expect(await files()).to.deep.equal([
      "capture-dark.png",
      "capture-light.png",
      "capture.json",
    ]);

    expect(await writeCapture(dir, DESK, "light", WEBP_NEXT, SHOWN)).to.equal(
      true,
    );
    expect(
      (await readCapture(dir, DESK, "light"))?.bytes.equals(WEBP_NEXT),
    ).to.equal(true);

    await deleteCapture(dir, DESK, "light");
    expect(await readCapture(dir, DESK, "light")).to.equal(undefined);
    expect((await readCapture(dir, DESK, "dark"))?.bytes.equals(PNG)).to.equal(
      true,
    );
    expect(await files()).to.deep.equal(["capture-dark.png", "capture.json"]);

    await deleteCapture(dir, DESK, "dark");
    expect(await files()).to.deep.equal([]);
    expect(await cardImages(dir, DESK, NOW)).to.deep.equal({});
  });
});
