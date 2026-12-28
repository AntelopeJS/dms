import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "@antelopejs/dms/e2e";

const SETTLE_MS = 5000;
const HYDRATION_WARNING = /hydrat/i;
const MOCKUP = "hydration";

function hydrationWarnings(page: Page): string[] {
  const warnings: string[] = [];
  page.on("console", (message) => {
    if (HYDRATION_WARNING.test(message.text()))
      warnings.push(message.text().slice(0, 400));
  });
  return warnings;
}

test.use({ dmsOptions: { backend: "dev" } });

test("a fresh load of a server-rendered page logs no hydration warning (fails when the server render and the browser merge a button's classes differently)", async ({
  adminPage,
}) => {
  const warnings = hydrationWarnings(adminPage);
  const answer = await adminPage.goto("/examples/overview");
  expect(answer?.ok()).toBe(true);
  await expect(
    adminPage.getByRole("heading", { name: /^Welcome to the AntelopeJS DMS/ }),
  ).toBeVisible();
  await adminPage.waitForTimeout(SETTLE_MS);
  expect(warnings).toEqual([]);
});

test("a fresh load of a Studio mockup page logs no hydration warning (fails when the Studio renders differently on the server and in the browser)", async ({
  adminPage,
  dms,
}) => {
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
      title: "Hydration",
      categories: [{ id: "root", title: "Root" }],
      pages: [
        {
          id: "home",
          title: "Home",
          category: "root",
          tree: [
            {
              type: "KpiCard",
              options: { title: "Revenue", staticValue: 9 },
            },
          ],
        },
      ],
    }),
  );
  const warnings = hydrationWarnings(adminPage);
  const answer = await adminPage.goto(`/studio/${MOCKUP}?page=home`);
  expect(answer?.ok()).toBe(true);
  await expect(
    adminPage
      .frameLocator("[data-dms-mockup-canvas] iframe")
      .getByText("Revenue"),
  ).toBeVisible();
  await adminPage.waitForTimeout(SETTLE_MS);
  expect(warnings).toEqual([]);
});
