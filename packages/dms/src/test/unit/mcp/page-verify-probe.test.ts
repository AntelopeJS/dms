import { expect } from "chai";
import { JSDOM } from "jsdom";
import { probePage } from "../../../mcp/page-verify";
import { domPage } from "../../helpers/dom-page";

const installed: string[] = [];

function installDom(dom: JSDOM): void {
  const { window } = dom;
  const globals = {
    window,
    document: window.document,
    Element: window.Element,
    Node: window.Node,
    SVGElement: window.SVGElement,
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, {
      value,
      configurable: true,
      writable: true,
    });
    installed.push(name);
  }
}

function removeDom(): void {
  for (const name of installed.splice(0)) {
    Reflect.deleteProperty(globalThis, name);
  }
}

async function productionVue(): Promise<typeof import("vue")> {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    return await import("vue");
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
}

describe("[unit] mcp page_verify probe", () => {
  afterEach(removeDom);

  it("finds the blocks of an app mounted from Vue's production build, which keeps no app instance, and counts the values still marked data-fixture (fails when a sample value goes uncounted)", async () => {
    const dom = new JSDOM('<!doctype html><div id="app"></div>');
    installDom(dom);
    const { createApp, defineComponent, h } = await productionVue();
    const Block = defineComponent({
      props: ["layoutPath", "componentId", "pageId", "component"],
      setup: () => () =>
        h("section", [h("b", { "data-fixture": "" }, "1,687")]),
    });
    const app = createApp({
      setup: () => () =>
        h("main", [
          h(Block, {
            layoutPath: "table",
            componentId: "table",
            pageId: "users",
            component: { componentName: "dms-table-view", component: Block },
          }),
        ]),
    });
    app.mount("#app");

    const probe = await probePage({ evaluate: async (fn) => fn() });

    expect(app._instance).to.equal(null);
    expect(
      probe.blocks.map(({ path, componentName }) => ({ path, componentName })),
    ).to.deep.equal([{ path: "table", componentName: "dms-table-view" }]);
    expect(
      dom.window.document
        .querySelector("section")
        ?.getAttribute("data-page-verify-path"),
    ).to.equal("table");
    expect(probe.fixtures).to.equal(1);
  });

  it("reads the custom component a mockup block is built by, and a block whose component the dashboard cannot resolve as an unknown component (fails a probe that pairs a deleted component's block as drawn)", async () => {
    const dom = new JSDOM('<!doctype html><div id="app"></div>');
    installDom(dom);
    const { createApp, defineComponent, h } = await productionVue();
    const Block = defineComponent({
      props: ["layoutPath", "componentId", "pageId", "component"],
      setup: () => () => h("section"),
    });
    createApp({
      setup: () => () =>
        h("main", [
          h(Block, {
            layoutPath: "loyalty",
            componentId: "loyalty",
            pageId: "customers",
            component: {
              componentName: "dms-composition",
              component: Block,
              options: { builtBy: { component: "ShopLoyaltyBanner" } },
            },
          }),
          h(Block, {
            layoutPath: "banner",
            componentId: "banner",
            pageId: "customers",
            component: { componentName: "ShopLoyaltyBanner" },
          }),
        ]),
    }).mount("#app");

    const probe = await probePage({ evaluate: async (fn) => fn() });

    expect(
      probe.blocks.map(({ path, builtBy, issue }) => ({
        path,
        builtBy,
        issue,
      })),
    ).to.deep.equal([
      { path: "loyalty", builtBy: "ShopLoyaltyBanner", issue: undefined },
      { path: "banner", builtBy: undefined, issue: "unknown_component" },
    ]);
  });

  it("measures the width the panel around the page scrolls over, since the dashboard's window never scrolls (fails when a page wider than its panel reads as fitting)", async () => {
    const WIDTH = 390;
    const inPanel = (contentWidth: number) =>
      domPage({
        content: "wide",
        run(document) {
          const main = document.querySelector("main");
          const panel = document.createElement("div");
          panel.style.overflowX = "auto";
          Object.defineProperties(panel, {
            scrollWidth: { value: contentWidth },
            clientWidth: { value: WIDTH },
          });
          main?.replaceWith(panel);
          if (main) panel.append(main);
        },
      });

    const wide = await probePage(inPanel(WIDTH + 510));
    expect(wide.documentWidth - wide.viewportWidth).to.equal(510);
    const fits = await probePage(inPanel(WIDTH));
    expect(fits.documentWidth).to.equal(fits.viewportWidth);
  });
});
