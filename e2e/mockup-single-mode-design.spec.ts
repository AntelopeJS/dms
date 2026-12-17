import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@antelopejs/dms/e2e";
import { KORA_PAGE, writeKoraMockup } from "./reference/helpers/kora-mockup.js";

/** The scratch design system that supports the dark mode only. */
const SYSTEM = "dark-only";
const MOCKUP = "kora-dark-only";
/** The frame the viewer draws the page in. */
const FRAME = "[data-dms-mockup-canvas] iframe";

test.use({ dmsOptions: { backend: "dev" } });

test("draws a mockup page dark under a dark-only design system whatever the page and the user's mode, and disables the canvas scheme tool with its reason (fails when the page's light theme or the user's light mode wins over the design system)", async ({
  adminPage: page,
  dms,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  const playground = dms.state.runPlayground ?? dms.state.playground;
  const folder = join(playground, "design-systems", SYSTEM);
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "theme.json"),
    JSON.stringify({ colorModes: ["dark"] }),
  );
  writeKoraMockup(playground, MOCKUP, SYSTEM, "light");

  await page.goto(`/studio/${MOCKUP}?page=${KORA_PAGE}&width=desktop`);

  const preview = page.frameLocator(FRAME);
  await expect(preview.locator("html")).toHaveClass(/\bdark\b/, {
    timeout: 60_000,
  });
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);

  const tool = page.locator("[data-dms-canvas-scheme]");
  await expect(tool).toBeDisabled();
  await expect(tool).toHaveAttribute("aria-pressed", "true");
  await tool.locator("xpath=..").hover();
  await expect(page.getByRole("tooltip")).toContainText(
    "The design system has a dark mode only",
  );
});
