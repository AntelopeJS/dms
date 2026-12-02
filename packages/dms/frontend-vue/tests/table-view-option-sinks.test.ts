// @vitest-environment jsdom
import { h, type FunctionalComponent } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  renderTableViewOnServer,
  tableViewRuntime,
} from "./helpers/table-view-runtime";
import type { JsonValue } from "../layers/dms-core/app/types/json";

const REGISTERED_DISPLAY = "OptionSinksDisplay";
const DISPLAY_ID = "x:display";

const Display: FunctionalComponent = () =>
  h("ol", { class: "registered-display" });

const UAlert: FunctionalComponent<{ title?: string }> = (props, { attrs }) =>
  h("div", { ...attrs, role: "alert" }, props.title);
UAlert.props = ["title"];

const serverHtml = (overrides: Parameters<typeof renderTableViewOnServer>[0]) =>
  renderTableViewOnServer(overrides, (app) => app.component("UAlert", UAlert));

async function serverRenderedTable(
  component: JsonValue,
): Promise<HTMLElement> {
  const host = document.createElement("div");
  host.innerHTML = await serverHtml({
    defaultDisplay: DISPLAY_ID,
    displays: [{ id: "table" }, { id: DISPLAY_ID, component }],
  });
  return host;
}

const issueOf = (host: HTMLElement) =>
  host.querySelector("[data-dms-preview-issue]")?.textContent;

beforeEach(async () => {
  window.history.replaceState(null, "", "/");
  localStorage.clear();
  await tableViewRuntime(async () => ({
    results: [{ _id: "1", name: "Ada" }],
    total: 1,
    offset: 0,
    limit: 10,
  }));
  vi.stubGlobal("resolveDmsComponent", (name: string) =>
    name === REGISTERED_DISPLAY ? Display : undefined,
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a display page data hands a table view", () => {
  it("draws the registered component it names (fails when every display from data is refused)", async () => {
    const host = await serverRenderedTable({ componentName: REGISTERED_DISPLAY });
    expect(host.querySelector(".registered-display")).not.toBeNull();
    expect(issueOf(host)).toBeUndefined();
  });

  it("draws an issue for a display given as a bare tag, never an element of that tag (fails when a display that is not a component is drawn as is)", async () => {
    const host = await serverRenderedTable(
      'img src="x" onerror="window.__pwn = 1"',
    );
    expect(host.querySelector("img, [onerror]")).toBeNull();
    expect(issueOf(host)).toBe("dms.block_preview.unknown_component");
  });
});

describe("a max height page data hands a table view", () => {
  it("keeps a height written as a math function on the scroll area (fails when calc() is refused)", async () => {
    const html = await serverHtml({ maxHeight: "calc(100vh - 2rem)" });
    expect(html).toContain("max-height:calc(100vh - 2rem);");
  });

  it("writes no second declaration from it (fails when a math function's content is not read)", async () => {
    const html = await serverHtml({
      maxHeight: "calc(1px);background:url(https://example.invalid/leak)",
    });
    expect(html).not.toContain("example.invalid");
    expect(html).not.toContain("max-height:");
  });
});
