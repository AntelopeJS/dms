import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Frame, Page } from "@playwright/test";
import { expect, test } from "@antelopejs/dms/e2e";

const MOCKUP = "sidebar-logo-alignment";
const VIEWPORT = { width: 1280, height: 900 };
const PREVIEW_PATH = "/dms-preview";
const FRAME_TIMEOUT_MS = 30_000;
const POLL_MS = 500;
const LOGO_HEIGHT_PX = 32;
/** Sub-pixel layout rounding the browser may leave between two edges. */
const TOLERANCE_PX = 0.5;
/** A logo whose drawing fills its file, with no blank space on any side. */
const FILLED_LOGO = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="40" viewBox="0 0 160 40"><rect width="160" height="40" fill="#0a7fc0"/></svg>',
)}`;

interface Edges {
  logoLeft: number;
  cardLeft: number;
  logoHeight: number;
  logoCentre: number;
  sidebarCentre: number;
}

async function drawnPreview(page: Page): Promise<Frame> {
  const deadline = Date.now() + FRAME_TIMEOUT_MS;
  for (;;) {
    const frame = page
      .frames()
      .find((candidate) => candidate.url().includes(PREVIEW_PATH));
    const drawn = await frame
      ?.getByRole("button", { name: /^Search/ })
      .first()
      .isVisible()
      .catch(() => false);
    if (frame && drawn) return frame;
    if (Date.now() > deadline)
      throw new Error("the preview frame drew no sidebar");
    await page.waitForTimeout(POLL_MS);
  }
}

/**
 * The sidebar's brand image, and the left edge of the content of the body below it, which is where its workspace card (the
 * mockup's switcher, dms-saas's widget in an app) starts. Measured in `frame`.
 */
function edgesIn(frame: Frame): Promise<Edges> {
  return frame.evaluate(() => {
    const logo = [...document.querySelectorAll("img")].find(
      (image) =>
        image.src.includes("/images/antelope-logo/") || image.dataset.logoProbe,
    );
    if (!logo) throw new Error("no sidebar logo");
    let header: Element | null = logo;
    while (header && !header.nextElementSibling?.querySelector("nav"))
      header = header.parentElement;
    const body = header?.nextElementSibling;
    if (!header || !body) throw new Error("no sidebar body below the logo");
    const bodyBox = body.getBoundingClientRect();
    const logoBox = logo.getBoundingClientRect();
    const headerBox = header.getBoundingClientRect();
    return {
      logoLeft: logoBox.left,
      cardLeft: bodyBox.left + parseFloat(getComputedStyle(body).paddingLeft),
      logoHeight: logoBox.height,
      logoCentre: logoBox.left + logoBox.width / 2,
      sidebarCentre: headerBox.left + headerBox.width / 2,
    };
  });
}

const DEFAULT_LOGO_FILES = ["light", "dark", "icon"];
/** How far, in file units, a drawing may sit from the edge of its file: the antialiasing of its outline. */
const BLANK_TOLERANCE_UNITS = 0.3;
const RASTER_SCALE = 16;

/** The blank space on each side of a served image's drawing, in the units of its file. */
function blankSpaceOf(page: Page, path: string): Promise<number[]> {
  return page.evaluate(
    async ([src, scale]) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth * scale;
      canvas.height = image.naturalHeight * scale;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("no canvas context");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let left = canvas.width;
      let top = canvas.height;
      let right = -1;
      let bottom = -1;
      for (let y = 0; y < canvas.height; y++)
        for (let x = 0; x < canvas.width; x++)
          if (data[(y * canvas.width + x) * 4 + 3] > 0) {
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
      return [
        left / scale,
        top / scale,
        (canvas.width - 1 - right) / scale,
        (canvas.height - 1 - bottom) / scale,
      ];
    },
    [path, RASTER_SCALE] as const,
  );
}

test.use({ dmsOptions: { backend: "dev" } });

test("in the expanded sidebar every logo starts on the left edge of the card position below it and is 32 px tall, and the collapsed icon is centred (fails when the brand row's side padding differs from the body's, the logo height differs, or a logo file carries blank space)", async ({
  adminPage,
  dms,
}) => {
  await adminPage.setViewportSize(VIEWPORT);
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
      title: "Sidebar logo alignment",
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
    }),
  );
  await adminPage.goto(`/mockup?name=${MOCKUP}&page=home`);
  const frame = await drawnPreview(adminPage);

  const defaultLogo = await edgesIn(frame);
  expect(
    Math.abs(defaultLogo.logoLeft - defaultLogo.cardLeft),
  ).toBeLessThanOrEqual(TOLERANCE_PX);
  expect(Math.abs(defaultLogo.logoHeight - LOGO_HEIGHT_PX)).toBeLessThanOrEqual(
    TOLERANCE_PX,
  );

  await frame.evaluate((src) => {
    const logo = [...document.querySelectorAll("img")].find((image) =>
      image.src.includes("/images/antelope-logo/"),
    );
    if (logo) {
      logo.dataset.logoProbe = "true";
      logo.removeAttribute("srcset");
      logo.src = src;
    }
  }, FILLED_LOGO);
  await expect
    .poll(async () => (await edgesIn(frame)).logoHeight, {
      timeout: FRAME_TIMEOUT_MS,
    })
    .toBeCloseTo(LOGO_HEIGHT_PX, 0);
  const customLogo = await edgesIn(frame);
  expect(
    Math.abs(customLogo.logoLeft - customLogo.cardLeft),
  ).toBeLessThanOrEqual(TOLERANCE_PX);

  await frame.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect
    .poll(
      async () => {
        const rail = await edgesIn(frame);
        return Math.abs(rail.logoCentre - rail.sidebarCentre);
      },
      { timeout: FRAME_TIMEOUT_MS },
    )
    .toBeLessThanOrEqual(TOLERANCE_PX);
});

test("the default logo files carry no blank space on any side (fails when light.svg, dark.svg or icon.svg has a viewBox wider than its drawing)", async ({
  adminPage,
}) => {
  await adminPage.goto("/");
  for (const name of DEFAULT_LOGO_FILES) {
    const blank = await blankSpaceOf(
      adminPage,
      `/images/antelope-logo/${name}.svg`,
    );
    for (const side of blank)
      expect(side, name).toBeLessThanOrEqual(BLANK_TOLERANCE_UNITS);
  }
});
