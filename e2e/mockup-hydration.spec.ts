import { expect, test } from "@antelopejs/dms/e2e";

const SETTLE_MS = 5000;
const HYDRATION_WARNING = /hydrat/i;

test.use({ dmsOptions: { backend: "dev" } });

test("a fresh load of a server-rendered page logs no hydration warning (fails when the server render and the browser merge a button's classes differently)", async ({
  adminPage,
}) => {
  const warnings: string[] = [];
  adminPage.on("console", (message) => {
    if (HYDRATION_WARNING.test(message.text()))
      warnings.push(message.text().slice(0, 400));
  });
  await adminPage.goto("/examples/overview");
  await adminPage.waitForTimeout(SETTLE_MS);
  expect(warnings).toEqual([]);
});
