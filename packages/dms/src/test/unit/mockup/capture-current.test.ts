import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import type { JsonObject } from "../../../mockup";
import {
  BASE,
  captureClient,
  listedImage,
  type Scheme,
  serveCaptures,
  SPEC,
  stateSchema,
  WEBP,
} from "../../helpers/mockup-capture";

describe("[unit] mockup routes: the images once the spec or the design changes", () => {
  const running = { design: "design-1", dms: "1.0.0" };
  const served = serveCaptures(running);
  const specFile = () => join(served().dir, "mockups", "desk", "spec.json");

  async function rewrite(spec: typeof SPEC) {
    await writeFile(specFile(), JSON.stringify(spec));
  }

  async function drawing(): Promise<string> {
    const state = await served().owner.get(BASE);
    return String(stateSchema.parse(state.data).firstPageDrawing);
  }

  async function upload(
    page = "home",
    shows?: string,
    drawnWith = running.design,
    scheme: Scheme = "light",
  ) {
    return served().owner.put(
      `${BASE}/capture?scheme=${scheme}&locale=en&page=${page}&drawing=${shows ?? (await drawing())}&design=${drawnWith}`,
      WEBP,
      { headers: { "Content-Type": "image/webp" }, validateStatus: () => true },
    );
  }

  const image = (scheme: Scheme = "light") =>
    listedImage(served().owner, scheme);

  async function files(): Promise<string[]> {
    return (await readdir(join(served().dir, "mockups", "desk")))
      .filter((file) => /^capture(-light|-dark)?\.(webp|png)$/.test(file))
      .sort();
  }

  const [home, orders] = SPEC.pages;
  const editedHome = {
    ...home,
    tree: [{ type: "KpiCard", options: { title: "Rewritten" } }],
  };

  beforeEach(async () => {
    running.design = "design-1";
    await rewrite(SPEC);
    const folder = join(served().dir, "mockups", "desk");
    await Promise.all(
      (await readdir(folder))
        .filter((file) => file.startsWith("capture"))
        .map((file) => rm(join(folder, file))),
    );
  });

  it("lists the image as stale once the first page is rewritten, so its card redraws it (fails when the image outlives an edit of the page it shows)", async () => {
    expect((await upload()).status).to.equal(200);

    await rewrite({ ...SPEC, pages: [editedHome, orders] });

    expect((await image())?.isCurrent).to.equal(false);
  });

  it("lists the image as stale once a reorder makes another page first, and current again when the first page returns (fails when the image outlives a reorder, or is deleted by it)", async () => {
    expect((await upload()).status).to.equal(200);
    const kept = await image();

    await rewrite({ ...SPEC, pages: [orders, home] });
    expect((await image())?.isCurrent).to.equal(false);

    await rewrite(SPEC);
    expect(await image()).to.deep.equal(kept);
  });

  it("keeps the image current when only another page changes (fails when the image is tied to the whole spec)", async () => {
    expect((await upload()).status).to.equal(200);
    const kept = await image();

    await rewrite({
      ...SPEC,
      title: "Renamed",
      pages: [home, { ...orders, title: "Sales" }],
    });

    expect(await image()).to.deep.equal(kept);
  });

  it("lists an image no upload recorded as stale with no locale, as one whose record is missing (fails when a missing record counts as a match)", async () => {
    await writeFile(
      join(served().dir, "mockups", "desk", "capture-light.webp"),
      WEBP,
    );

    const listed = await image();

    expect(listed?.isCurrent).to.equal(false);
    expect(listed).to.not.have.property("locale");
  });

  it("refuses an image drawn from a spec an edit has since replaced, and writes nothing (fails when the upload stamps the new spec on the old image)", async () => {
    const drawn = await drawing();
    await rewrite({ ...SPEC, pages: [editedHome, orders] });

    const late = await upload("home", drawn);

    expect(late.status).to.equal(409);
    expect(await files()).to.deep.equal([]);
    expect(await image()).to.equal(undefined);
  });

  it("lists the image as stale once the design changes, current again when the design returns, and refuses an image drawn with the design before (fails when the card outlives a change to the colours it shows)", async () => {
    expect((await upload()).status).to.equal(200);
    const kept = await image();

    running.design = "design-2";
    expect((await image())?.isCurrent).to.equal(false);
    const late = await upload("home", undefined, "design-1");
    expect(late.status).to.equal(409);

    running.design = "design-1";
    expect(await image()).to.deep.equal(kept);

    running.design = "design-2";
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await upload()).status).to.equal(200);
    const redrawn = await image();
    expect(redrawn?.isCurrent).to.equal(true);
    expect(redrawn?.capturedAt).to.not.equal(kept?.capturedAt);
  });
});

describe("[unit] mockup routes: the images once a layout or a named composition changes", () => {
  const running = { design: "design-1", dms: "1.0.0" };
  const served = serveCaptures(running);
  const { put, listed } = captureClient(served, running);
  const [home, orders] = SPEC.pages;

  const rewrite = (spec: JsonObject) =>
    writeFile(
      join(served().dir, "mockups", "desk", "spec.json"),
      JSON.stringify(spec),
    );

  it("lists the image as stale once the custom layout its page is drawn in changes (fails when the layout is left out of what the image shows)", async () => {
    const inLayout = (html: string) => ({
      ...SPEC,
      layouts: [{ id: "kiosk", title: "Kiosk", header: { html } }],
      pages: [{ ...home, layout: { type: "custom", id: "kiosk" } }, orders],
    });
    await rewrite(inLayout("<b>One</b>"));
    await put(WEBP);
    const before = await listed("light");
    await rewrite(inLayout("<b>Two</b>"));

    expect(before?.isCurrent).to.equal(true);
    expect((await listed("light"))?.isCurrent).to.equal(false);
  });

  it("lists the image as stale once a named composition its page uses changes, and not one it does not (fails when the definition is left out of what the image shows, or every definition is part of it)", async () => {
    const components = join(served().dir, "design", "components");
    const define = (name: string, title: string) =>
      writeFile(
        join(components, `${name}.json`),
        JSON.stringify({
          props: { title: { default: title } },
          tree: { component: "DmsCardPanel" },
        }),
      );
    await mkdir(components, { recursive: true });
    await define("banner", "One");
    await define("other", "One");
    await rewrite({
      ...SPEC,
      pages: [
        {
          ...home,
          tree: [{ type: "Composition", options: { uses: "banner" } }],
        },
        orders,
      ],
    });
    await put(WEBP);
    await define("other", "Two");
    const afterOther = await listed("light");
    await define("banner", "Two");
    const afterBanner = await listed("light");
    await rm(join(served().dir, "design"), { recursive: true });

    expect(afterOther?.isCurrent).to.equal(true);
    expect(afterBanner?.isCurrent).to.equal(false);
  });
});
