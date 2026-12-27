import { expect } from "chai";
import {
  checkInteractions,
  type DataBlock,
  type Interaction,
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

/** Marks the empty fields of a form invalid when it is submitted. */
function validateOnSubmit(form: Element, onValid: () => void = () => {}): void {
  form.querySelector("[type=submit]")?.addEventListener("click", (event) => {
    event.preventDefault();
    const empty = [...form.querySelectorAll("input")].filter(
      (input) => (input.getAttribute("value") ?? "") === "",
    );
    for (const input of empty) input.setAttribute("aria-invalid", "true");
    if (empty.length === 0) onValid();
  });
  form.addEventListener("input", (event) => {
    const { target } = event;
    for (const input of form.querySelectorAll("input")) {
      if (input === target) input.removeAttribute("aria-invalid");
    }
  });
}

function formsOf(interactions: Interaction[]): Interaction[] {
  return interactions.filter(({ kind }) => kind === "form");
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

describe("[unit] page_verify forms", function () {
  this.timeout(CHECK_TIMEOUT_MS);

  it("checks the form of the dialog a button opens, not the page's own form behind it (fails when the first form in the document is taken for it)", async () => {
    const { interactions } = await check({
      content: `<form id="own"><input name="a"><button type="submit">Save</button></form><button id="open">New order</button>`,
      run(document) {
        for (const form of all(document, "#own")) validateOnSubmit(form);
        document.querySelector("#open")?.addEventListener("click", () => {
          const dialog = document.createElement("div");
          dialog.setAttribute("role", "dialog");
          dialog.innerHTML = `<form><input name="ref"><button type="submit">Create</button></form>`;
          document.body.append(dialog);
          for (const form of all(document, "[role=dialog] form")) {
            validateOnSubmit(form);
          }
        });
      },
    });

    expect(formsOf(interactions).map(({ detail }) => detail)).to.deep.equal([
      "validation shown on an empty submit",
      "validation shown on an empty submit",
    ]);
  });

  it("leaves out a form in a tab that is not shown (fails when it submits that form through the visible one's button)", async () => {
    const form = `<form><input name="a"><button type="submit">Save</button></form>`;
    const { interactions } = await check({
      content: `<div>${form}</div><div style="display:none">${form}</div>`,
      run(document) {
        for (const each of all(document, "form")) validateOnSubmit(each);
      },
    });

    expect(formsOf(interactions).map(({ ok }) => ok)).to.deep.equal([true]);
  });

  const VALIDATED = `<form><input name="ref"><button type="submit">Create</button></form>`;

  it("fails a form that takes the sample values and sends no write (fails when valid fields alone count as a write)", async () => {
    const { interactions } = await check(
      {
        content: VALIDATED,
        run(document) {
          for (const form of all(document, "form")) validateOnSubmit(form);
        },
      },
      guardOf(true),
    );

    const [form] = formsOf(interactions);
    expect(form?.ok).to.equal(false);
    expect(form?.detail).to.include("no write followed");
  });

  it("passes a form that sends its write once it holds the sample values", async () => {
    const guard = guardOf(true);
    const { interactions } = await check(
      {
        content: VALIDATED,
        run(document) {
          for (const form of all(document, "form")) {
            validateOnSubmit(form, () => guard.writes.push("POST /api/orders"));
          }
        },
      },
      guard,
    );

    expect(formsOf(interactions).map(({ ok }) => ok)).to.deep.equal([true]);
    expect(guard.writes).to.deep.equal(["POST /api/orders"]);
  });
});
