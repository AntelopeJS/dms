import { expect } from "chai";
import { captureScreens } from "../../../mcp/mockup-export";
import { budget } from "../../helpers/budgets";
import { studioBrowser } from "../../helpers/studio-browser";

const LOADS_PER_100_PAGES = budget("mockupExport", "viewerLoadsPer100Pages");

/** `id` as a page to draw, or as a state of a page when it names one as `page~state`. */
function targetOf(id: string) {
  const [page = id, state] = id.split("~");
  return {
    id,
    hasBlocks: false,
    ...(state && { state: { page, name: state } }),
  };
}

function capture(
  ids: readonly string[],
  browser: ReturnType<typeof studioBrowser>,
) {
  return captureScreens(
    {
      name: "fleet-crm",
      pages: ids.map(targetOf),
      origin: "http://dms.test",
    },
    {
      onDrawn: () => undefined,
      signal: new AbortController().signal,
      onShot: async () => undefined,
    },
    async (drawn) => drawn,
    browser.open,
  );
}

const HUNDRED_PAGES = Array.from(
  { length: 100 },
  (_, index) => `page-${index}`,
);

describe("mockup export capture", () => {
  it("draws 100 pages in page order with the Studio loaded at most as often as the budget allows (fails when each page loads the Studio anew)", async () => {
    const browser = studioBrowser();
    const drawn = await capture(HUNDRED_PAGES, browser);
    expect(drawn).to.deep.equal(HUNDRED_PAGES);
    expect(browser.loads.length).to.be.at.most(LOADS_PER_100_PAGES);
    expect(browser.loads.length + browser.opened.length).to.equal(100);
  });

  it("draws a page and its 99 states with the Studio loaded at most as often as the budget allows (fails when a state of the page a tab shows loads the Studio anew)", async () => {
    const targets = [
      "board",
      ...Array.from({ length: 99 }, (_, index) => `board~state-${index}`),
    ];
    const browser = studioBrowser();
    const drawn = await capture(targets, browser);
    expect(drawn).to.deep.equal(targets);
    expect(browser.loads.length).to.be.at.most(LOADS_PER_100_PAGES);
    expect(browser.loads.length + browser.opened.length).to.equal(100);
  });

  it("leaves out a page its tab fails to open and draws every other one (fails when one failed page stops its tab or the export)", async () => {
    const failing = HUNDRED_PAGES[50];
    const browser = studioBrowser({ failing });
    const drawn = await capture(HUNDRED_PAGES, browser);
    expect(drawn).to.deep.equal(HUNDRED_PAGES.filter((id) => id !== failing));
  });
});
