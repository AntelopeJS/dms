// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { PreviewBlockRect } from "../layers/dms-ui/app/entries/utils/blockPreview";
import { buildPage } from "./helpers/mockup-build-page";
import { flush } from "./helpers/mockup-runtime";
import { overviewDriver } from "./helpers/mockup-overview";
import { stubObjectUrls } from "./helpers/object-urls";

const page = buildPage();
const { mount, report, find, texts, click, pick } = page;
const urls = stubObjectUrls();
const { findAll, bootLive, spyOn, drawFrom, answerCapture } = overviewDriver(
  page.viewer,
);

/** The box of the page's own content on every image of the tests: with the 24 pixels kept around it, the image shows 1000 by 500 pixels from 200, 100, which an outline 6 pixels off its block is placed against. */
const CONTENT = { x: 224, y: 124, width: 952, height: 452 };

const at = (path: string, x: number, y: number, width: number) => ({
  path,
  rect: { x, y, width, height: 88 },
});
/** Where the blocks of the quote sit: on the mockup's page the discounts, then the lines in their card; on the app's the notes, then its lines in theirs. */
const LAYOUTS = new Map<string, PreviewBlockRect[]>([
  [
    "quote",
    [
      at("block-0", 206, 106, 988),
      at("block-1", 206, 206, 988),
      at("block-1.lines", 306, 256, 288),
    ],
  ],
  [
    "~built/quote",
    [
      at("block-0", 206, 306, 488),
      at("block-1", 206, 406, 988),
      at("block-1.lines", 706, 456, 188),
    ],
  ],
]);

const framed = () =>
  findAll("[data-dms-mockup-overview-slot]").flatMap(
    ({ dataset }) => dataset.dmsMockupOverviewSlot || [],
  );

/** Has the hidden frames draw every image the page lacks. */
async function drawEvery(): Promise<void> {
  const drawn = new Set<string>();
  const next = () => framed().find((id) => !drawn.has(id));
  await bootLive();
  for (let id = next(); id !== undefined; id = next()) {
    await drawFrom(id, LAYOUTS.get(id) ?? [], CONTENT);
    await answerCapture(id, new Blob([id], { type: "image/webp" }));
    drawn.add(id);
    await bootLive();
  }
}

/** Each outline of the image under `caption`: its kind, then its box in percent of the image. */
const outlines = (caption: string) =>
  findAll(
    `[data-dms-mockup-build-image="${caption}"] [data-dms-mockup-build-outline]`,
  ).map(({ dataset, style }) => {
    const box = [style.left, style.top, style.width, style.height];
    return `${dataset.dmsMockupBuildOutlineKind} ${box.map(Number.parseFloat).join(" ")}`;
  });
const captions = () =>
  findAll("[data-dms-mockup-build-image]").map(
    ({ dataset }) => dataset.dmsMockupBuildImage,
  );
const statusOf = (caption: string) =>
  find(
    `[data-dms-mockup-build-image="${caption}"] [data-dms-mockup-build-preview-status]`,
  )?.dataset.dmsMockupBuildPreviewStatus;
const thumbnails = () =>
  findAll("[data-dms-mockup-build-thumbnail]").map(
    ({ dataset }) => dataset.dmsMockupBuildThumbnail,
  );
const lineOf = (kind: string) => `[data-dms-mockup-build-change="${kind}"]`;

describe("the images of the build page", () => {
  it("draws the images no capture holds without a visit to the diagram, the page picked first and beside the app's, says they are on their way, and keeps the mockup's for the diagram (fails when a page waits for the diagram, or an image of the app's rows is stored)", async () => {
    await mount();
    expect(thumbnails()).toEqual(Array.from({ length: 7 }, () => "empty"));
    expect(statusOf("after")).toBe("pending");

    await bootLive();
    expect(framed().slice(0, 2)).toEqual(["quote", "~built/quote"]);

    await drawEvery();

    expect(thumbnails()).toEqual(Array.from({ length: 7 }, () => "image"));
    expect(statusOf("before")).toBeUndefined();
    expect(find("[data-dms-mockup-build-captures]")).toBeNull();
    const stored = page.runtime().pageCaptures.uploads.map((sent) => sent.page);
    expect([...new Set(stored)].sort()).toEqual([
      "customers",
      "home",
      "invoices",
      "lead",
      "leads",
      "quote",
      "stock",
    ]);
  });

  it("draws the app's page once, whatever the other frames go on to (fails when a frame that moves to another page has the others start again, which throws their images away)", async () => {
    await mount();
    await bootLive();
    const posted = spyOn("~built/quote");

    await drawFrom("quote", LAYOUTS.get("quote") ?? [], CONTENT);
    await answerCapture("quote", new Blob(["quote"], { type: "image/webp" }));

    expect(framed()).not.toContain("quote");
    expect(posted.filter(({ type }) => type === "render")).toEqual([]);
  });

  it("outlines each block added and changed on the mockup's image, and each changed and removed on the app's, where that image shows it (fails when a block is outlined on the wrong side, at the other image's place, or a nested one is lost)", async () => {
    await mount();
    await drawEvery();

    expect(captions()).toEqual(["before", "after"]);
    expect(outlines("after")).toEqual([
      "added 0 0 100 20",
      "changed 10 30 30 20",
    ]);
    expect(outlines("before")).toEqual([
      "removed 0 40 50 20",
      "changed 50 70 20 20",
    ]);
  });

  it("says why the app gives no image of a page today, and shows the one image of a page to create (fails when the page waits for an image that never comes)", async () => {
    await mount();
    await drawEvery();

    await pick("page:stock");
    expect(statusOf("before")).toBe("not_served");
    await pick("page:lead");
    expect(statusOf("before")).toBe("needs_record");
    await pick("page:customers");
    expect(captions()).toEqual(["new"]);
    expect(find("[data-dms-mockup-build-show]")).toBeNull();
  });

  it("shows a block removed on the app's image, from the mockup's image too, its outline lit (fails when the line of a removed block leads nowhere)", async () => {
    await mount();
    await drawEvery();
    const [, , after] = findAll("[data-dms-mockup-build-show] [role=radio]");
    after?.click();
    await flush();
    expect(captions()).toEqual(["after"]);

    await click(lineOf("removed"));

    expect(captions()).toEqual(["before"]);
    const lit = findAll("[data-dms-mockup-build-outline]").filter(
      ({ classList }) => classList.contains("ring-primary"),
    );
    expect(lit.map(({ dataset }) => dataset.dmsMockupBuildOutlineKind)).toEqual(
      ["removed"],
    );
  });

  it("scrolls to a block removed once its image comes, when its line was clicked before that (fails when the click is lost and the block stays below the fold)", async () => {
    await mount();
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    const scrolledTo = () =>
      scroll.mock.contexts.flatMap((element) =>
        element instanceof HTMLElement
          ? (element.dataset.dmsMockupBuildOutlineKind ?? [])
          : [],
      );
    expect(statusOf("before")).toBe("pending");
    await click(lineOf("removed"));
    expect(scrolledTo()).toEqual([]);

    await drawEvery();

    expect(scrolledTo()).toEqual(["removed"]);
  });

  it("releases the images of the app's pages with the viewer (fails when each visit leaks them)", async () => {
    await mount();
    await drawEvery();
    const built = urls.created.filter(({ image }) => image.size > 0);
    const before = urls.revoked.length;

    page.viewer().unmount();

    expect(built.length).toBeGreaterThan(0);
    expect(urls.revoked.length).toBeGreaterThan(before);
  });
});

describe("the ways out of the build page", () => {
  it("opens a changed block in the Studio, selected, and comes back to the same page of the list with the same ticks (fails when the way back resets the page)", async () => {
    await mount();
    await click('[data-dms-mockup-build-tick="customers"]');
    await pick("page:quote");
    const ticks = page.ticks();

    await click(lineOf("added"));

    expect(page.runtime().route.query).toMatchObject({ page: "quote" });
    expect(page.runtime().route.query).not.toHaveProperty("mode");
    expect(texts("[data-dms-mockup-build-return]")).toEqual([
      "dms.mockup.build_page.back dms.mockup.build_page.added Discounts",
    ]);

    await click("[data-dms-mockup-build-back]");

    expect(page.runtime().route.query).toEqual({ mode: "build" });
    expect(page.picked()).toBe("page:quote");
    expect(page.ticks()).toEqual(ticks);
    expect(ticks).toContain("customers off");
    expect(find("[data-dms-mockup-build-return]")).toBeNull();
  });

  it("opens a data model in the database, and a comment on its page (fails when either leads to the diagram)", async () => {
    await mount();

    await pick("model:Quote");
    expect(texts("[data-dms-mockup-build-field]")).toEqual([
      "id string",
      "Customer Customer",
    ]);
    await click("[data-dms-mockup-build-open-model]");
    expect(find("[data-dms-mockup-database]")).not.toBeNull();

    await click("[data-dms-mockup-build-back]");
    expect(page.picked()).toBe("model:Quote");

    await pick("comment:n1");
    await click("[data-dms-mockup-build-open-comment]");
    expect(page.runtime().route.query).toMatchObject({ page: "quote" });
    expect(find("[data-dms-mockup-build-return]")).not.toBeNull();
  });

  it("offers the way back only where the build page led to (fails when it stays over a page the user opened otherwise)", async () => {
    await mount();
    await click("[data-dms-mockup-build-open-page]");
    expect(find("[data-dms-mockup-build-return]")).not.toBeNull();

    await click('[data-dms-mockup-crumb="diagram"]');
    expect(find("[data-dms-mockup-build-return]")).toBeNull();
  });
});

describe("the images during a build", () => {
  it("keeps the app's page as it was before the build while the agent changes it, and shows the page alone once built (fails when the image of before becomes the one of after)", async () => {
    await mount();
    await drawEvery();
    await report(["quote building"]);

    expect(captions()).toEqual(["before", "after"]);
    expect(statusOf("before")).toBeUndefined();

    await report(["quote built"]);
    expect(captions()).toEqual(["page"]);
    expect(page.changes()).toEqual([]);
  });
});
