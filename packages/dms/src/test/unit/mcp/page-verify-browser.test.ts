import { expect } from "chai";
import { launchBrowser } from "../../../mcp/page-verify";
import { NoBrowserError } from "../../../mcp/page-verify/browser";

const LEFT_OUT = "this install left out";

async function failureOf(load: Parameters<typeof launchBrowser>[0]) {
  try {
    await launchBrowser(load);
  } catch (error: unknown) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("the browser launched");
}

function throwing(message: string) {
  return () => {
    throw new Error(message);
  };
}

describe("[unit] page_verify loads Playwright", () => {
  it("asks for the package only when the install has none", async () => {
    expect(
      await failureOf(
        throwing(
          "Cannot find module 'playwright-core'\nRequire stack:\n- /app/browser.js",
        ),
      ),
    ).to.include(LEFT_OUT);
  });

  it("answers why an installed package does not load (fails when any failure reads as a missing package)", async () => {
    for (const reason of [
      "EACCES: permission denied, open 'index.js'",
      "Cannot find module './lib/coreBundle'",
    ]) {
      const message = await failureOf(throwing(reason));
      expect(message).to.include(reason);
      expect(message).to.not.include(LEFT_OUT);
    }
  });

  it("says an installed package without a Chromium launcher is one it cannot drive (fails when it reads as a missing package)", async () => {
    const message = await failureOf(() => ({ firefox: {} }));
    expect(message).to.include("chromium");
    expect(message).to.not.include(LEFT_OUT);
  });

  it("answers why the browser installer does not load once Playwright did (fails when that reads as a missing package)", async () => {
    const reason = "Package subpath './lib/coreBundle' is not defined";
    const message = await failureOf((id) => {
      if (id !== "playwright-core") throw new Error(reason);
      return {
        chromium: { launch: throwing("Executable doesn't exist at /cache") },
      };
    });
    expect(message).to.include(reason);
    expect(message).to.not.include(LEFT_OUT);
  });

  it("downloads nothing when it may not install, and says this machine has no browser, whether Playwright or its Chromium is missing (fails when the drawing ahead downloads Chromium or warns on such a machine)", async () => {
    const asked: string[] = [];
    const noChromium = (id: string) => {
      asked.push(id);
      return {
        chromium: { launch: throwing("Executable doesn't exist at /cache") },
      };
    };
    const reasons = [];
    for (const load of [
      throwing("Cannot find module 'playwright-core'"),
      noChromium,
    ]) {
      reasons.push(
        await launchBrowser(load, { install: false }).then(
          () => "launched",
          (error: unknown) => error instanceof NoBrowserError,
        ),
      );
    }
    expect(reasons).to.deep.equal([true, true]);
    expect(asked).to.deep.equal(["playwright-core"]);
  });
});
