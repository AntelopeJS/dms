// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOCKUP_WRITE_DELAY_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSpec";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const WORDS = new Map([
  ["$helio", "Helio"],
  ["$helio.about", "About Helio"],
]);

const SPEC: MockupSpecDocument = {
  version: 1,
  pages: [
    { id: "orders", title: "$helio", description: "$helio.about", tree: [] },
  ],
};

const STATE = mockupState({
  pages: [mockupPage({ id: "orders", title: "$helio", tree: [], paths: {} })],
});

let runtime: MockupRuntime;
let viewer: MountedViewer;

const row = () =>
  viewer.host.querySelector('[data-dms-mockup-page-row="orders"]');

async function saved(): Promise<void> {
  await new Promise((resolve) =>
    setTimeout(resolve, MOCKUP_WRITE_DELAY_MS + 50),
  );
  await flush();
}

/** Opens the page's rename field from the list, then presses Enter on what `type` makes of its text. */
async function rename(type: (shown: string) => string): Promise<string> {
  row()
    ?.querySelector<HTMLElement>('[aria-label="dms.mockup.page_rename"]')
    ?.click();
  await flush();
  const input = row()?.querySelector("input");
  if (!input) throw new Error("no rename field");
  const shown = input.value;
  input.value = type(shown);
  input.dispatchEvent(new Event("input"));
  await flush();
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  await saved();
  return shown;
}

beforeEach(async () => {
  runtime = stubMockupRuntime({ spec: structuredClone(SPEC) });
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => WORDS.get(text) ?? text,
  }));
  viewer = await mountViewer();
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
  viewer.host
    .querySelector<HTMLElement>('[data-dms-mockup-panel-tab="pages"]')
    ?.click();
  await flush();
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

const description = () => {
  const field = viewer.host.querySelector<HTMLTextAreaElement>(
    "textarea[data-dms-mockup-page-description], [data-dms-mockup-page-description] textarea",
  );
  if (!field) throw new Error("no description field");
  return field;
};

describe("a page title or description that is a translation key", () => {
  it("is listed by its translation (fails when the key is drawn)", () => {
    expect(row()?.textContent).toContain("Helio");
    expect(row()?.textContent).not.toContain("$helio");
  });

  it("opens the rename field on the translation and keeps the key when it is left as is (fails when the field holds the key or the translation replaces it)", async () => {
    const version = runtime.file.version;

    expect(await rename((shown) => ` ${shown} `)).toBe("Helio");
    expect(runtime.file.version).toBe(version);
  });

  it("saves a new title as typed (fails when a rename of a key title is dropped)", async () => {
    await rename(() => "Solar");

    expect(runtime.file.spec.pages[0]?.title).toBe("Solar");
  });

  it("shows the description's translation in the inspector and keeps the key when the field is left as it opened (fails when the field holds the key or leaving it writes the translation)", async () => {
    const version = runtime.file.version;

    expect(description().value).toBe("About Helio");
    description().dispatchEvent(new FocusEvent("focus"));
    description().dispatchEvent(new Event("change"));
    description().dispatchEvent(new FocusEvent("blur"));
    await saved();

    expect(runtime.file.version).toBe(version);
  });
});
