import { z } from "zod";
import type { Page } from "../page-verify/playwright";
import { BrowserFailureSchema } from "../tool";
import type { ContrastAlert, ContrastRead } from "./report";

const CLICK_TIMEOUT_MS = 5_000;
const PANEL_TIMEOUT_MS = 10_000;
const POLL_MS = 400;
const POLL_ATTEMPTS = 10;
const MORE_BUTTON = "[data-dms-mockup-more]";
const HEALTH_ITEM = "[data-dms-mockup-health]";
const PANEL_OPEN = `!!document.querySelector("[data-dms-mockup-health-panel]")`;
const PANEL_CLOSED = `!document.querySelector("[data-dms-mockup-health-panel]")`;

const RawAlertsSchema = z.array(
  z.object({
    severity: z.string(),
    role: z.string(),
    pair: z.string(),
    message: z.string(),
  }),
);

/**
 * Runs in the Studio: the contrast findings the open Health panel lists,
 * each by its severity, role and pair attributes and the message it shows.
 */
export function readContrastFindings(): z.input<typeof RawAlertsSchema> {
  return [
    ...document.querySelectorAll('[data-dms-health-finding="contrast"]'),
  ].map((item) => ({
    severity: item.getAttribute("data-dms-health-severity") ?? "",
    role: item.getAttribute("data-dms-health-role") ?? "",
    pair: item.getAttribute("data-dms-health-pair") ?? "",
    message: (
      item.querySelector("[data-dms-health-message]")?.textContent ?? ""
    )
      .replaceAll(/\s+/g, " ")
      .trim(),
  }));
}

/** The alerts a raw read holds: those of severity `error` or `warning`. */
export function contrastAlerts(raw: unknown): ContrastAlert[] {
  return RawAlertsSchema.parse(raw).flatMap(
    ({ severity, role, pair, message }) =>
      severity === "error" || severity === "warning"
        ? [{ severity, role, pair, message }]
        : [],
  );
}

/** Runs in the Studio: why the design system did not load, as the open Health panel says it. */
export function readDesignProblem(): string | undefined {
  return document
    .querySelector(
      '[data-dms-health-finding="design-problem"] [data-dms-health-message]',
    )
    ?.textContent.replaceAll(/\s+/g, " ")
    .trim();
}

async function toggleHealth(page: Page): Promise<void> {
  await page.locator(MORE_BUTTON).first().click({ timeout: CLICK_TIMEOUT_MS });
  await page.locator(HEALTH_ITEM).first().click({ timeout: CLICK_TIMEOUT_MS });
}

async function closeHealth(page: Page): Promise<void> {
  await toggleHealth(page);
  await page.waitForFunction(PANEL_CLOSED, undefined, {
    timeout: PANEL_TIMEOUT_MS,
  });
}

/** Reads the findings until two reads in a row agree, since the panel fills as the design system loads. */
async function settledAlerts(page: Page): Promise<ContrastAlert[]> {
  let previous = "";
  let alerts: ContrastAlert[] = [];
  for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt += 1) {
    alerts = contrastAlerts(await page.evaluate(readContrastFindings));
    const read = JSON.stringify(alerts);
    if (read === previous) break;
    previous = read;
    await page.waitForTimeout(POLL_MS);
  }
  return alerts;
}

/**
 * Opens the Studio's Health panel as a user does, from the top bar's menu,
 * reads its contrast findings and closes it: the Studio computes them from
 * the stylesheets of its own document, which the backend cannot read. The
 * read says why when the panel cannot be opened or read.
 */
export async function readContrast(page: Page): Promise<ContrastRead> {
  try {
    await toggleHealth(page);
    await page.waitForFunction(PANEL_OPEN, undefined, {
      timeout: PANEL_TIMEOUT_MS,
    });
    const alerts = await settledAlerts(page);
    const problem = await page.evaluate(readDesignProblem);
    await closeHealth(page).catch(() => undefined);
    return problem === undefined ? { alerts } : { unreadable: problem };
  } catch (error) {
    return {
      unreadable: BrowserFailureSchema.parse(error),
    };
  }
}
