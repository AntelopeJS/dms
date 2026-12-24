import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@antelopejs/dms/e2e";

const MOCKUP = "canvas-chrome";
const VIEWPORT = { width: 1440, height: 900 };
const DRAWN_TIMEOUT_MS = 30_000;
/** One canvas width on each side of 60rem, 40rem and 30rem, with a phone's two. */
const WIDTHS = [1440, 768, 560, 390, 343];
const MINIMAP_FROM_PX = 640;
const ZOOM_LEVEL_FROM_PX = 480;

const SPEC = {
  version: 1,
  title: "Canvas chrome",
  pages: [
    {
      id: "home",
      title: "Home",
      description: "Home",
      tree: [
        { type: "KpiCard", options: { title: "Revenue", staticValue: 9 } },
      ],
    },
  ],
  entities: {
    customers: {
      fields: { name: { type: "string" } },
      rows: [{ name: "Durand" }],
    },
    orders: {
      fields: { customerId: { type: "ref", to: "customers" } },
      rows: [],
    },
  },
};

/** Gives the canvas the width it would have beside wider panels or on a smaller screen. */
async function resizeCanvas(page: Page, width: number): Promise<void> {
  await page
    .locator(".dms-canvas-container")
    .first()
    .evaluate((canvas, px) => {
      canvas.style.flex = "none";
      canvas.style.width = `${px}px`;
    }, width);
}

/** Whether two elements are drawn over one another. */
async function overlaps(one: Locator, other: Locator): Promise<boolean> {
  const [a, b] = await Promise.all([one.boundingBox(), other.boundingBox()]);
  if (!a || !b) throw new Error("an element to compare is not drawn");
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

async function openMockup(page: Page, folder: string): Promise<void> {
  mkdirSync(join(folder, "mockups", MOCKUP), { recursive: true });
  writeFileSync(
    join(folder, "mockups", MOCKUP, "spec.json"),
    JSON.stringify(SPEC),
  );
  await page.setViewportSize(VIEWPORT);
  await page.goto(`/studio/${MOCKUP}`);
}

test.use({ dmsOptions: { backend: "dev" } });

test("the minimap of the mockup canvas stays clear of its toolbar, and it and the zoom level leave a narrow canvas (fails when a corner panel is left where the toolbar reaches, or the minimap or the level stays on a phone)", async ({
  adminPage,
  dms,
}) => {
  await openMockup(adminPage, dms.state.runPlayground ?? dms.state.playground);
  const toolbar = adminPage.locator(".dms-canvas-toolbar");
  const minimap = adminPage.locator("[data-dms-canvas-minimap]");
  const level = adminPage.locator("[data-dms-canvas-zoom-level]");
  await expect(minimap).toBeVisible({ timeout: DRAWN_TIMEOUT_MS });

  for (const width of WIDTHS) {
    await resizeCanvas(adminPage, width);
    await expect(toolbar).toBeVisible();
    await expect(level).toBeVisible({ visible: width >= ZOOM_LEVEL_FROM_PX });
    await expect(minimap).toBeVisible({ visible: width >= MINIMAP_FROM_PX });
    if (width >= MINIMAP_FROM_PX)
      await expect
        .poll(() => overlaps(minimap, toolbar), { message: `${width} px` })
        .toBe(false);
  }
});

test("the legend and the minimap of the database diagram stay clear of its toolbar, the legend by both rows of a wrapped one (fails when only the mockup canvas's chrome keeps clear)", async ({
  adminPage,
  dms,
}) => {
  await openMockup(adminPage, dms.state.runPlayground ?? dms.state.playground);
  await adminPage
    .getByRole("radio", { name: "Database" })
    .click({ timeout: DRAWN_TIMEOUT_MS });
  const toolbar = adminPage.locator(".dms-canvas-toolbar");
  const legend = adminPage.locator(".vue-flow__panel.bottom.left");
  const minimap = adminPage.locator(".vue-flow__minimap");
  await expect(legend).toBeVisible({ timeout: DRAWN_TIMEOUT_MS });

  for (const width of WIDTHS) {
    await resizeCanvas(adminPage, width);
    await expect(minimap).toBeVisible({ visible: width >= MINIMAP_FROM_PX });
    await expect
      .poll(() => overlaps(legend, toolbar), { message: `${width} px` })
      .toBe(false);
    if (width >= MINIMAP_FROM_PX)
      await expect
        .poll(() => overlaps(minimap, toolbar), { message: `${width} px` })
        .toBe(false);
  }
});
