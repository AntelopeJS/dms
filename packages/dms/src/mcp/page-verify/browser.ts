import { Logging } from "@antelopejs/interface-core/logging";
import type { z } from "zod";
import {
  type Browser,
  CoreBundleSchema,
  PlaywrightModuleSchema,
} from "./playwright";

const PLAYWRIGHT_PACKAGE = "playwright-core";
/** Playwright's browser installer, the one its own `install` command runs, in the one internal entry the package exports. */
const INSTALLER_BUNDLE = `${PLAYWRIGHT_PACKAGE}/lib/coreBundle`;
const PACKAGE_NOT_FOUND = `Cannot find module '${PLAYWRIGHT_PACKAGE}'`;
const HEADLESS_SHELL = "chromium-headless-shell";
const MISSING_EXECUTABLE = "Executable doesn't exist";
const MISSING_PLAYWRIGHT = `page_verify drives Chromium through ${PLAYWRIGHT_PACKAGE}, an optional dependency of @antelopejs/dms that this install left out. Install the dependencies without --no-optional, then call page_verify again.`;

type PackageLoader = (id: string) => ReturnType<NodeJS.Require>;

/**
 * An entry of Playwright, parsed. It is required by name, never imported: its
 * declarations do not compile under the TypeScript the DMS builds with.
 *
 * @throws Error saying the package is missing, why it does not load, or what
 * it lacks.
 */
function loadPlaywright<T>(
  load: PackageLoader,
  entry: string,
  schema: z.ZodType<T>,
): T {
  let loaded: unknown;
  try {
    loaded = load(entry);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      reason.startsWith(PACKAGE_NOT_FOUND)
        ? MISSING_PLAYWRIGHT
        : `page_verify could not load ${entry}: ${reason}`,
      { cause: error },
    );
  }
  const parsed = schema.safeParse(loaded);
  if (parsed.success) return parsed.data;
  const lacking = parsed.error.issues.map(({ path }) => path.join("."));
  throw new Error(
    `page_verify cannot drive the installed ${PLAYWRIGHT_PACKAGE}: ${entry} has no usable ${lacking.join(", ")}.`,
  );
}

async function installChromium(load: PackageLoader): Promise<void> {
  const installer = loadPlaywright(load, INSTALLER_BUNDLE, CoreBundleSchema);
  Logging.Info(
    "[DMS] page_verify: installing the headless Chromium Playwright pins (first use only, about 330 MB in Playwright's browser cache)…",
  );
  const installed = await installer.installBrowsersForNpmInstall([
    HEADLESS_SHELL,
  ]);
  if (installed === false) {
    throw new Error(
      "page_verify needs Chromium, and PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD forbids downloading it. Unset it, or install it with `npx playwright-core install chromium-headless-shell`.",
    );
  }
  Logging.Info("[DMS] page_verify: Chromium is installed.");
}

/** What a launch that may not install rejects with when this machine has no browser to draw with: Playwright or its Chromium is missing. */
export class NoBrowserError extends Error {}

/**
 * Launches the headless Chromium the installed Playwright pins, downloading
 * it first when this machine has none: the browser lives in Playwright's own
 * cache, never in the project or a production install. With `install` false,
 * it downloads nothing and rejects with {@link NoBrowserError} instead.
 */
export async function launchBrowser(
  load: PackageLoader = require,
  { install = true }: { install?: boolean } = {},
): Promise<Browser> {
  let playwright: z.infer<typeof PlaywrightModuleSchema>;
  try {
    playwright = loadPlaywright(
      load,
      PLAYWRIGHT_PACKAGE,
      PlaywrightModuleSchema,
    );
  } catch (error) {
    if (install) throw error;
    throw new NoBrowserError(String(error), { cause: error });
  }
  try {
    return await playwright.chromium.launch({ headless: true });
  } catch (error) {
    if (!(
      error instanceof Error && error.message.includes(MISSING_EXECUTABLE)
    )) {
      throw error;
    }
    if (!install) throw new NoBrowserError(error.message, { cause: error });
  }
  await installChromium(load);
  return playwright.chromium.launch({ headless: true });
}
