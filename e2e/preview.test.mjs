import assert from "node:assert/strict";
import test from "node:test";
import { frameWith, PREVIEW_PATH, previewFrame, previewStates } from "./journeys/mockups/preview.mjs";

await test("previewStates waits until the preview frame reports the expected non-loading block states", async () => {
  let reads = 0;
  const frame = {
    url: () => `http://127.0.0.1:5010${PREVIEW_PATH}?frame=page`,
    async evaluate() {
      reads += 1;
      return reads === 1 ? ["loading", "ready"] : ["ready", "ready"];
    },
  };
  const page = {
    frames: () => [frame],
    async waitForTimeout() {},
  };
  assert.deepEqual(await previewStates(page, 2), ["ready", "ready"]);
  assert.equal(reads, 2);
});

await test("previewFrame picks only the frame=page preview iframe", () => {
  const overview = { url: () => `http://127.0.0.1:5010${PREVIEW_PATH}?frame=overview` };
  const other = { url: () => "http://127.0.0.1:5010/studio/demo?page=home" };
  const pageFrame = { url: () => `http://127.0.0.1:5010${PREVIEW_PATH}?frame=page&mockup=demo` };
  assert.equal(previewFrame({ frames: () => [other, overview, pageFrame] }), pageFrame);
  assert.equal(previewFrame({ frames: () => [other, overview] }), undefined);
});

await test("frameWith waits for activation=drawn and polls until the selector is visible in the page frame", async () => {
  let checks = 0;
  /** @type {string[]} */
  const waited = [];
  const pageFrame = {
    url: () => `http://127.0.0.1:5010${PREVIEW_PATH}?frame=page`,
    locator(selector) {
      waited.push(`frame:${selector}`);
      return {
        first() {
          return {
            async isVisible() {
              checks += 1;
              return checks >= 2;
            },
          };
        },
      };
    },
  };
  const page = {
    locator(selector) {
      waited.push(`page:${selector}`);
      return { async waitFor() {} };
    },
    frames: () => [pageFrame],
    async waitForTimeout() {},
  };
  assert.equal(await frameWith(page, "[data-dms-preview-block]", 500), pageFrame);
  assert.equal(waited[0], 'page:[data-dms-mockup-activation="drawn"]');
  assert.equal(checks, 2);

  const missing = {
    locator: () => ({ async waitFor() {} }),
    frames: () => [],
    async waitForTimeout() {
      await new Promise((resolve) => setTimeout(resolve, 10));
    },
  };
  await assert.rejects(frameWith(missing, "[data-missing]", 5), /never drew \[data-missing\]/);
});
