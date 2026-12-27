import { expect } from "chai";
import {
  checkInteractions,
  type DataBlock,
  tabData,
  type WriteGuard,
} from "../../../mcp/page-verify";
import { domPage, type DomPageSource } from "../../helpers/dom-page";

const URL = "http://dms.test/page";
const ORIGIN = "http://dms.test";
const CHECK_TIMEOUT_MS = 20_000;

function guardOf(submit: boolean): WriteGuard {
  return { submit, writes: [] };
}

function check(source: DomPageSource, guard = guardOf(false)) {
  return checkInteractions(domPage(source), URL, ORIGIN, guard);
}

function all(document: Document, selector: string): Element[] {
  return [...document.querySelectorAll(selector)];
}

/** Selects the tab clicked and draws in `#panel` what `panels` holds for it. */
function selectOnClick(document: Document, panels: string[] = []): void {
  const tabs = all(document, "[role=tab]");
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => {
      for (const other of tabs) {
        other.setAttribute("aria-selected", String(other === tab));
      }
      const panel = document.querySelector("#panel");
      if (panel) panel.innerHTML = panels[index] ?? "";
    });
  });
}

function tabsMarkup(count: number): string {
  return Array.from(
    { length: count },
    (_, index) =>
      `<button role="tab" aria-selected="${index === 0}">T${index + 1}</button>`,
  ).join("");
}

describe("[unit] page_verify tabs", function () {
  this.timeout(CHECK_TIMEOUT_MS);

  it("selects every tab of a page with eight, so the blocks of the last ones are not reported missing (fails when it stops at the sixth)", async () => {
    const { interactions, tabs } = await check({
      content: tabsMarkup(8),
      run: (document) => selectOnClick(document),
    });

    expect(interactions.map(({ ok }) => ok)).to.deep.equal(
      Array.from({ length: 7 }, () => true),
    );
    expect(tabs).to.have.length(7);
  });

  it("leaves a disabled tab alone (fails when a tab made to refuse clicks is reported broken)", async () => {
    const { interactions } = await check({
      content: `${tabsMarkup(1)}<button role="tab" aria-selected="false" disabled>Soon</button>`,
      run: (document) => selectOnClick(document),
    });

    expect(interactions).to.deep.equal([]);
  });

  it("reports the data of a block only a tab draws, once, and keeps the state read on load (fails when an empty table behind a tab goes unreported)", async () => {
    const block = (path: string, state: string) =>
      `<div data-dms-block="${path}" data-dms-block-type="TableView" data-dms-block-state="${state}"></div>`;
    const { tabs } = await check({
      content: `${block("top", "ok")}${tabsMarkup(3)}<div id="panel"></div>`,
      run: (document) =>
        selectOnClick(document, [
          "",
          block("tabs.orders", "empty"),
          block("tabs.orders", "empty"),
        ]),
    });
    const onLoad: DataBlock[] = [
      { path: "top", type: "TableView", state: "ok", viewport: "desktop" },
    ];

    expect(
      tabData(tabs, onLoad, "desktop", [
        {
          path: "tabs.orders",
          component: "dms-table-view",
          source: "/api/orders/list",
        },
      ]),
    ).to.deep.equal([
      {
        path: "tabs.orders",
        type: "TableView",
        state: "empty",
        viewport: "desktop",
        source: "/api/orders/list",
      },
    ]);
  });
});
