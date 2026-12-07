import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Frame, Page } from "@playwright/test";
import { expect, test } from "@antelopejs/dms/e2e";
import { z } from "zod";

const MOCKUP = "frame-parity";
const VIEWPORT = { width: 1280, height: 900 };
const PREVIEW_PATH = "/dms-preview";
const FRAME_TIMEOUT_MS = 30_000;
const POLL_MS = 500;
/** How far, in pixels, a mockup part may sit from the real one. */
const TOLERANCE_PX = 1;

/** Where the parts of a page sit, in pixels: below the top bar or the top of the stage, and in from its sides. */
interface Offsets {
  h1?: number;
  block: number;
  left: number;
  right: number;
}

/** The selectors of the parts measured, in the real dashboard or in the mockup's frame. */
interface Parts {
  /** What the offsets are measured from: the top bar of a dashboard page, the stage of an empty one. */
  edge: string;
  /** The page header's row, on a dashboard page. */
  title?: string;
  /** What the first block is the first box of. */
  page: string;
}

const REAL_DASHBOARD = {
  edge: "[data-dms-persistent-header]",
  title: "[data-dms-page-region] section:has(h1)",
  page: "[data-dms-page-region]",
} satisfies Parts;
const MOCK_DASHBOARD: Parts = {
  edge: "[data-dms-preview-top-bar]",
  title: "[data-dms-preview-header]",
  page: "[data-dms-preview-block]",
};
/** `EmptyLayout`'s stage is the parent of its `main`. */
const REAL_EMPTY: Parts = {
  edge: "div:has(> main[data-dms-page-content])",
  page: "main[data-dms-page-content] > *",
};
const MOCK_EMPTY: Parts = {
  edge: "[data-dms-preview-stage]",
  page: "[data-dms-preview-block]",
};

const headerSchema = z.object({ title: z.string(), description: z.string() });

/** Where the title row, its `h1` and the page's first block sit, measured in `target`. */
async function offsetsOf(target: Page | Frame, parts: Parts): Promise<Offsets> {
  const offsets = await target.evaluate((selectors) => {
    const firstBox = (from: Element | null | undefined) => {
      for (let at = from; at; at = at.firstElementChild) {
        const box = at.getBoundingClientRect();
        if (box.height > 0 && box.width > 0) return box;
      }
      return undefined;
    };
    const edge = document
      .querySelector(selectors.edge)
      ?.getBoundingClientRect();
    const titleRow =
      selectors.title === undefined
        ? undefined
        : document.querySelector(selectors.title);
    const block = firstBox(
      titleRow
        ? titleRow.nextElementSibling
        : document.querySelector(selectors.page),
    );
    if (!edge || !block) return undefined;
    const from = titleRow ? edge.bottom : edge.top;
    const row = titleRow?.getBoundingClientRect() ?? block;
    const h1 = titleRow?.querySelector("h1")?.getBoundingClientRect();
    return {
      ...(h1 && { h1: h1.top - from }),
      block: block.top - from,
      left: row.left - edge.left,
      right: edge.right - row.right,
    };
  }, parts);
  if (!offsets) throw new Error(`no ${parts.edge} or first block to measure`);
  return offsets;
}

async function drawnPreview(page: Page): Promise<Frame> {
  const deadline = Date.now() + FRAME_TIMEOUT_MS;
  for (;;) {
    const frame = page
      .frames()
      .find((candidate) => candidate.url().includes(PREVIEW_PATH));
    const drawn = await frame
      ?.locator("[data-dms-preview-block]")
      .first()
      .isVisible()
      .catch(() => false);
    if (frame && drawn) return frame;
    if (Date.now() > deadline)
      throw new Error("the preview frame drew no block");
    await page.waitForTimeout(POLL_MS);
  }
}

/** The real page at `path`, measured, and the title and description its mockup copies so both headers are as tall. */
async function realDashboardPage(page: Page, path: string) {
  await page.goto(path);
  const row = page.locator(REAL_DASHBOARD.title).first();
  await expect(row).toBeVisible();
  const header = headerSchema.parse({
    title: (await row.locator("h1").innerText()).trim(),
    description: (await row.locator("p").first().innerText()).trim(),
  });
  return { header, offsets: await offsetsOf(page, REAL_DASHBOARD) };
}

function expectWithin(mock: Offsets, real: Offsets): void {
  expect(mock.h1 === undefined).toBe(real.h1 === undefined);
  for (const part of ["h1", "block", "left", "right"] as const) {
    const gap = Math.abs((mock[part] ?? 0) - (real[part] ?? 0));
    expect(gap, part).toBeLessThanOrEqual(TOLERANCE_PX);
  }
}

test.use({ dmsOptions: { backend: "dev" } });

test("a mockup page sits in its frame where the real page sits in the dashboard, in the default, settings and empty layouts (fails when the frame pads a mockup page otherwise than the real dashboard)", async ({
  adminPage,
  dms,
}) => {
  await adminPage.setViewportSize(VIEWPORT);
  const realDefault = await realDashboardPage(
    adminPage,
    "/charts/chart-period",
  );
  const realSettings = await realDashboardPage(
    adminPage,
    "/settings/user/profile",
  );
  await adminPage.goto("/page-access/access-empty-layout");
  await expect(adminPage.locator(REAL_EMPTY.page).first()).toBeVisible();
  const realEmpty = await offsetsOf(adminPage, REAL_EMPTY);

  const card = {
    type: "KpiCard",
    options: { title: "Revenue", staticValue: 9 },
  };
  const folder = join(
    dms.state.runPlayground ?? dms.state.playground,
    "mockups",
    MOCKUP,
  );
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "spec.json"),
    JSON.stringify({
      version: 1,
      title: "Frame parity",
      pages: [
        { id: "default", ...realDefault.header, tree: [card] },
        {
          id: "settings",
          ...realSettings.header,
          layout: "settings",
          tree: [card],
        },
        {
          id: "empty",
          title: "Empty",
          description: "Empty",
          layout: "empty",
          tree: [card],
        },
      ],
    }),
  );

  const cases = [
    { id: "default", parts: MOCK_DASHBOARD, real: realDefault.offsets },
    { id: "settings", parts: MOCK_DASHBOARD, real: realSettings.offsets },
    { id: "empty", parts: MOCK_EMPTY, real: realEmpty },
  ];
  for (const { id, parts, real } of cases) {
    await adminPage.goto(`/mockup?name=${MOCKUP}&page=${id}`);
    const frame = await drawnPreview(adminPage);
    expect(await frame.evaluate(() => window.innerWidth)).toBe(VIEWPORT.width);
    expectWithin(await offsetsOf(frame, parts), real);
  }
});
