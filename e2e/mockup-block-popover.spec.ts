import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Frame, Locator, Page } from "@playwright/test";
import { expect, test } from "@antelopejs/dms/e2e";

const MOCKUP = "block-popover";
const VIEWPORT = { width: 1280, height: 900 };
const PREVIEW_PATH = "/dms-preview";
const FRAME_TIMEOUT_MS = 30_000;
const POLL_MS = 250;
/** The band the canvas chrome (pins, banners) draws over the top of the canvas. */
const CHROME_BAND_PX = 56;
/** The extended page of the playground: its `content` block is a stack that holds the `tasks` table. */
const BUILT_PAGE = "library.pages.page-extension";
const NESTED_ANCHOR = "content.tasks";
const FROZEN_TOAST = /real content, interactions disabled/;

const HANDLE = "[data-dms-mockup-drag-handle]";
const CANVAS = "main[data-dms-mockup-canvas]";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const kpi = (title: string) => ({
  type: "KpiCard",
  options: { title, staticValue: 12 },
});

const items = (label: string) =>
  [1, 2, 3].map((n) => ({
    label: `${label} ${n}`,
    value: `${n}`,
  }));

/** The spec's pages: each is a case, and no two share a block. */
const PAGES = [
  {
    id: "root",
    title: "Root",
    tree: [kpi("Above one"), kpi("Above two"), kpi("Root target")],
  },
  {
    id: "containers",
    title: "Containers",
    tree: [
      kpi("Lead"),
      {
        type: "Grid",
        children: [{ type: "GridRow", children: [kpi("Grid child")] }],
      },
      { type: "Section", children: [kpi("Section child")] },
      {
        type: "Card",
        options: { title: "A card" },
        children: [kpi("Card child")],
      },
    ],
  },
  {
    id: "items",
    title: "Items",
    tree: [
      kpi("Lead"),
      {
        type: "StatGroup",
        options: {
          items: [1, 2, 3].map((n) => ({
            eyebrow: `Stat ${n}`,
            value: n * 10,
          })),
        },
      },
      { type: "KeyValueList", options: { items: items("Fact") } },
    ],
  },
  {
    id: "extension",
    title: "Extension",
    extends: BUILT_PAGE,
    before: NESTED_ANCHOR,
    tree: [
      kpi("Nested spec block"),
      {
        type: "sketch",
        options: {
          caption: "Tall sketch",
          height: 3000,
          html: '<div class="tall">Tall sketch</div>',
          css: ".tall{height:3000px;padding:24px}",
        },
      },
      {
        type: "sketch",
        options: {
          caption: "Second tall sketch",
          height: 3000,
          html: '<div class="tall">Second tall sketch</div>',
          css: ".tall{height:3000px;padding:24px}",
        },
      },
    ],
  },
  {
    id: "top",
    title: "Top",
    layout: "empty",
    tree: [kpi("Top target"), kpi("Below")],
  },
  {
    id: "tall",
    title: "Tall",
    tree: [
      {
        type: "sketch",
        options: {
          caption: "Tall sketch",
          height: 2400,
          html: '<div class="tall" data-tall-sketch>Tall sketch</div>',
          css: ".tall{height:2400px;padding:24px}",
        },
      },
    ],
  },
];

async function drawnPreview(page: Page, marker: string): Promise<Frame> {
  const deadline = Date.now() + FRAME_TIMEOUT_MS;
  for (;;) {
    const frame = page
      .frames()
      .find((candidate) => candidate.url().includes(PREVIEW_PATH));
    const drawn = await frame
      ?.getByText(marker, { exact: false })
      .first()
      .isVisible()
      .catch(() => false);
    if (frame && drawn) return frame;
    if (Date.now() > deadline)
      throw new Error(`the preview frame never drew ${marker}`);
    await page.waitForTimeout(POLL_MS);
  }
}

/** Where `inner` sits in the page that holds the frame, as the pointer sees it. */
async function pageBox(frame: Frame, inner: Locator): Promise<Box> {
  const element = await frame.frameElement();
  const outer = await element.boundingBox();
  const rect = await inner.evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return { x, y, width, height, inner: window.innerWidth };
  });
  if (!outer) throw new Error("the preview frame has no box");
  const scale = outer.width / rect.inner;
  return {
    x: outer.x + rect.x * scale,
    y: outer.y + rect.y * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  };
}

/** Clicks at `at` of `inner`, the centre by default, without scrolling it first. */
async function clickAt(
  page: Page,
  frame: Frame,
  inner: Locator,
  at: { x?: number; y?: number } = {},
): Promise<void> {
  const box = await pageBox(frame, inner);
  await page.mouse.click(
    box.x + (at.x ?? box.width / 2),
    box.y + (at.y ?? box.height / 2),
  );
}

/** Opens the page and waits for its frame to take clicks: until the viewer has it drawn, a click on it falls through to the canvas. */
async function openPage(page: Page, id: string, marker: string) {
  await page.goto(`/studio/${MOCKUP}?page=${id}`);
  await expect(page.locator(CANVAS)).toBeVisible();
  await expect(
    page.locator("[data-dms-mockup-activation]"),
    "the frame takes clicks",
  ).toHaveAttribute("data-dms-mockup-activation", "drawn", {
    timeout: FRAME_TIMEOUT_MS,
  });
  return drawnPreview(page, marker);
}

/** The block's popover must be on screen, inside the canvas below its chrome, and nothing may paint over it. */
async function expectPopoverReachable(page: Page): Promise<void> {
  const handle = page.locator(HANDLE);
  await expect(handle, "the drag handle shows").toBeVisible();
  const state = await page.evaluate(
    ({ handleSelector, canvasSelector, band }) => {
      const handleNode = document.querySelector(handleSelector);
      const canvas = document.querySelector(canvasSelector);
      if (!handleNode || !canvas) return undefined;
      const box = handleNode.getBoundingClientRect();
      const view = canvas.getBoundingClientRect();
      const topmost = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      return {
        box: {
          left: box.left,
          top: box.top,
          right: box.right,
          bottom: box.bottom,
        },
        view: {
          left: view.left,
          top: view.top,
          right: view.right,
          bottom: view.bottom,
        },
        band,
        isTopmost: topmost !== null && handleNode.contains(topmost),
      };
    },
    { handleSelector: HANDLE, canvasSelector: CANVAS, band: CHROME_BAND_PX },
  );
  if (!state) throw new Error("no handle or canvas to measure");
  const { box, view } = state;
  expect(
    box.left,
    "the handle is not left of the canvas",
  ).toBeGreaterThanOrEqual(view.left);
  expect(
    box.right,
    "the handle is not right of the canvas",
  ).toBeLessThanOrEqual(view.right);
  expect(
    box.top,
    "the handle sits below the canvas's top band and the chrome over it",
  ).toBeGreaterThanOrEqual(view.top + state.band);
  expect(box.bottom, "the handle is not below the canvas").toBeLessThanOrEqual(
    view.bottom,
  );
  expect(state.isTopmost, "nothing paints over the handle").toBe(true);
}

async function writeSpec({
  adminPage,
  dms,
}: {
  adminPage: Page;
  dms: { state: { runPlayground?: string; playground: string } };
}): Promise<void> {
  await adminPage.setViewportSize(VIEWPORT);
  const folder = join(
    dms.state.runPlayground ?? dms.state.playground,
    "mockups",
    MOCKUP,
  );
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "spec.json"),
    JSON.stringify({ version: 1, title: "Block popover", pages: PAGES }),
  );
}

test.use({ dmsOptions: { backend: "dev" } });

test.describe("the block popover of the mockup builder", () => {
  test.beforeEach(writeSpec);

  test("shows for a root block below other blocks (fails when the popover is dropped for a root block)", async ({
    adminPage,
  }) => {
    const frame = await openPage(adminPage, "root", "Root target");
    await clickAt(adminPage, frame, frame.getByText("Root target").first());
    await expectPopoverReachable(adminPage);
  });

  for (const child of ["Grid child", "Section child", "Card child"]) {
    test(`shows for the ${child} of a container (fails when the popover is only drawn for a root block)`, async ({
      adminPage,
    }) => {
      const frame = await openPage(adminPage, "containers", child);
      await clickAt(adminPage, frame, frame.getByText(child).first());
      await expectPopoverReachable(adminPage);
    });
  }

  for (const [label, item] of [
    ["a StatGroup", "Stat 2"],
    ["a KeyValueList", "Fact 2"],
  ]) {
    test(`shows for an item of ${label} (fails when a selected item gets an outline and no toolbar)`, async ({
      adminPage,
    }) => {
      const frame = await openPage(adminPage, "items", item);
      const target = frame
        .locator("[data-dms-item]")
        .filter({ hasText: item })
        .first();
      await clickAt(adminPage, frame, target);
      await expectPopoverReachable(adminPage);
    });
  }

  test("shows for a spec block nested inside a built block of an extended page (fails when the click on a nested spec block resolves to the built root and clears the selection)", async ({
    adminPage,
  }) => {
    const frame = await openPage(adminPage, "extension", "Nested spec block");
    await clickAt(
      adminPage,
      frame,
      frame.getByText("Nested spec block").first(),
    );
    await expectPopoverReachable(adminPage);
  });

  test("tells a built block of an extended page is read-only when it is clicked (fails when the click is swallowed without the notice)", async ({
    adminPage,
  }) => {
    const frame = await openPage(adminPage, "extension", "Nested spec block");
    await clickAt(
      adminPage,
      frame,
      frame.locator("[data-dms-preview-frozen-layer]").first(),
    );
    await expect(
      adminPage.locator("[data-slot=title]").filter({ hasText: FROZEN_TOAST }),
    ).toBeVisible();
  });

  test("shows for the first block of a page with no header, flush with the canvas top (fails when the toolbar is drawn above the block, out of the canvas)", async ({
    adminPage,
  }) => {
    const frame = await openPage(adminPage, "top", "Top target");
    await clickAt(adminPage, frame, frame.getByText("Top target").first());
    await expectPopoverReachable(adminPage);
  });

  test("shows for a block taller than the canvas scrolled until its top is out of view (fails when the toolbar stays at the block's top, scrolled away)", async ({
    adminPage,
  }) => {
    await openPage(adminPage, "tall", "Tall sketch");
    await adminPage
      .locator(CANVAS)
      .evaluate((canvas) => canvas.scrollTo({ top: 800 }));
    await adminPage.waitForTimeout(POLL_MS);
    const view = await adminPage.locator(CANVAS).boundingBox();
    if (!view) throw new Error("no canvas box");
    await adminPage.mouse.click(
      view.x + view.width / 2,
      view.y + view.height / 2,
    );
    await expectPopoverReachable(adminPage);
  });
});

test.describe("the read-only notice of a built block in the mockup builder", () => {
  test.beforeEach(writeSpec);

  for (const preview of [false, true]) {
    test(`shows the read-only notice inside the visible canvas for a built block of an extended page taller than the canvas, ${preview ? "in Preview" : "in edit mode"}, scrolled or not (fails when the notice is drawn at the foot of the page frame, out of view)`, async ({
      adminPage,
    }) => {
      const frame = await openPage(adminPage, "extension", "Nested spec block");
      if (preview) {
        await adminPage.locator("[data-dms-mockup-preview-toggle]").click();
      }
      const layer = frame.locator("[data-dms-preview-frozen-layer]").first();
      const canvas = adminPage.locator(CANVAS);
      const notice = adminPage
        .locator("[data-slot=title]")
        .filter({ hasText: FROZEN_TOAST });
      for (const top of [0, 1200]) {
        await canvas.evaluate((node, y) => node.scrollTo({ top: y }), top);
        await adminPage.waitForTimeout(POLL_MS);
        const frameBox = await frame
          .frameElement()
          .then((e) => e.boundingBox());
        const view = await canvas.boundingBox();
        if (!frameBox || !view) throw new Error("no frame or canvas box");
        expect(
          frameBox.y + frameBox.height,
          "the page is taller than the canvas",
        ).toBeGreaterThan(view.y + view.height);
        await layer.scrollIntoViewIfNeeded();
        await clickAt(adminPage, frame, layer);
        await expect(notice).toHaveCount(1);
        await expect(notice).toBeVisible();
        const box = await notice.boundingBox();
        const viewport = adminPage.viewportSize();
        if (!box || !viewport) throw new Error("no notice box");
        expect(
          box.y + box.height,
          "the notice ends in the viewport",
        ).toBeLessThanOrEqual(viewport.height);
        expect(
          box.y,
          "the notice starts in the viewport",
        ).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        expect(box.x).toBeGreaterThanOrEqual(0);
        await expect(notice).toBeHidden({ timeout: FRAME_TIMEOUT_MS });
      }
    });
  }
});
