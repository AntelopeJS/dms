import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { JSDOM } from "jsdom";
import {
  analyzePages,
  assemblePage,
  assembleReport,
  type AssembleContext,
  contrastAlerts,
  drawsContent,
  type FrameFacts,
  observeFrame,
  type PageFacts,
  type PageObservation,
  readContrast,
  readContrastFindings,
  withheldScreenshot,
} from "../../../mcp/mockup-verify";
import { compileSpec, mockupNameSchema, parseSpec } from "../../../mockup";
import { domPage } from "../../helpers/dom-page";
import { mockupTool, NAME, run, useWorkspace } from "../../helpers/mockup-mcp";

const ORIGIN = "http://localhost:3001";
const SHOWN: AssembleContext = { origin: ORIGIN, restricted: false };
const DEMO = mockupNameSchema.parse("demo");
const installed: string[] = [];

function installDom(dom: JSDOM): void {
  const { window } = dom;
  const globals = {
    window,
    document: window.document,
    Element: window.Element,
    Node: window.Node,
    getComputedStyle: window.getComputedStyle.bind(window),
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

/** The facts of the only page of `source`, compiled as the Studio compiles it. */
function factsOf(source: JsonValue): PageFacts {
  const read = parseSpec(JSON.stringify(source));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  const [facts] = analyzePages(read.spec, compileSpec(DEMO, read.spec));
  if (facts === undefined) throw new Error("the spec has no page");
  return facts;
}

const SOUND_FRAME: FrameFacts = {
  states: [],
  issues: [],
  sketches: [],
  overflow: [],
  components: {},
};

function observation(
  facts: PageFacts,
  more: Partial<PageObservation> = {},
): PageObservation {
  return {
    facts,
    drawn: true,
    console: [],
    requests: [],
    emptySketches: [],
    frame: SOUND_FRAME,
    ...more,
  };
}

const PLAIN_PAGE = factsOf({
  version: 1,
  pages: [{ id: "home", title: "Home", tree: [] }],
});

const REFUSED_PAGE = factsOf({
  version: 1,
  pages: [
    {
      id: "home",
      title: "Home",
      tree: [
        { type: "sketch", options: { html: "<script>alert(1)</script>" } },
      ],
    },
  ],
});

/** The layout path the viewer draws the node at `pointer` of `facts` at. */
function layoutPathOf(facts: PageFacts, pointer: string): string {
  const found = [...facts.paths].find(([, at]) => at === pointer);
  if (found === undefined) throw new Error(`no layout path draws ${pointer}`);
  return found[0];
}

describe("[unit] mockup_verify report", () => {
  it("lists a console error, an empty block and a refused sketch each in its own field and in failures, and is not ok (fails a report that keeps one in failures only, or says ok)", () => {
    const page = assemblePage(
      observation(REFUSED_PAGE, {
        console: [{ level: "error", text: "TypeError: x is undefined" }],
        frame: {
          ...SOUND_FRAME,
          states: [{ path: "root0", type: "TableView", state: "empty" }],
          sketches: [
            {
              path: layoutPathOf(REFUSED_PAGE, "/pages/0/tree/0"),
              frameHeight: 0,
            },
          ],
        },
      }),
      SHOWN,
    );
    const report = assembleReport("demo", { alerts: [] }, [page]);

    expect(page.console).to.deep.equal([
      { level: "error", text: "TypeError: x is undefined", count: 1 },
    ]);
    expect(page.blocks).to.deep.equal([
      { path: "root0", component: "TableView", state: "empty" },
    ]);
    expect(page.sketches).to.have.lengthOf(1);
    expect(page.sketches[0]).to.include({
      path: "/pages/0/tree/0",
      problem: "refused",
    });
    expect(page.sketches[0]?.reason).to.include("static HTML and CSS");
    expect(page.failures).to.have.lengthOf(3);
    expect(page.failures.join("\n")).to.include("TypeError: x is undefined");
    expect(page.failures.join("\n")).to.include("root0 (TableView) is empty");
    expect(page.failures.join("\n")).to.include("/pages/0/tree/0 is refused");
    expect(report.ok).to.equal(false);
  });
});

describe("[unit] mockup_verify overflow findings", () => {
  it("names an overflowing block by its spec pointer and the frame's own layout as the page, the widest overshoot each (fails a report that names a layout path no spec holds)", () => {
    const facts = factsOf({
      version: 1,
      pages: [
        {
          id: "home",
          title: "Home",
          tree: [{ type: "sketch", options: { html: "<p>a</p>" } }],
        },
      ],
    });
    const block = layoutPathOf(facts, "/pages/0/tree/0");
    const page = assemblePage(
      observation(facts, {
        frame: {
          ...SOUND_FRAME,
          overflow: [
            { path: block, overflowPx: 40 },
            { path: "content", overflowPx: 30 },
            { path: "page", overflowPx: 90 },
          ],
        },
      }),
      SHOWN,
    );

    expect(page.overflow).to.deep.equal([
      { path: "/pages/0/tree/0", overflowPx: 40 },
      { path: "page", overflowPx: 90 },
    ]);
  });
});

describe("[unit] mockup_verify sketch findings", () => {
  it("reports a sketch the compiler refused once, as refused and not again as drawn empty (fails a report that lists the DOM's empty frame beside the refusal)", () => {
    const drawnAt = layoutPathOf(REFUSED_PAGE, "/pages/0/tree/0");
    const page = assemblePage(
      observation(REFUSED_PAGE, {
        frame: {
          ...SOUND_FRAME,
          sketches: [{ path: drawnAt, frameHeight: 120 }],
        },
        emptySketches: [drawnAt],
      }),
      SHOWN,
    );

    expect(page.sketches.map(({ problem }) => problem)).to.deep.equal([
      "refused",
    ]);
  });

  it("reports a sketch drawn with no frame or an empty document as empty, at its spec pointer (fails a probe that trusts the frame's height alone)", () => {
    const facts = factsOf({
      version: 1,
      pages: [
        {
          id: "home",
          title: "Home",
          tree: [
            { type: "sketch", options: { html: "<p>fine</p>" } },
            { type: "sketch", options: { html: "<div></div>" } },
          ],
        },
      ],
    });
    const firstPath = layoutPathOf(facts, "/pages/0/tree/0");
    const secondPath = layoutPathOf(facts, "/pages/0/tree/1");
    const page = assemblePage(
      observation(facts, {
        frame: {
          ...SOUND_FRAME,
          sketches: [
            { path: firstPath, frameHeight: 120 },
            { path: secondPath, frameHeight: 120 },
          ],
        },
        emptySketches: [secondPath],
      }),
      SHOWN,
    );

    expect(page.sketches).to.deep.equal([
      { path: "/pages/0/tree/1", problem: "empty" },
    ]);
  });

  it("reads a notice drawn as an invalid sketch as a refused sketch and no block (fails a report that counts it as a block issue too)", () => {
    const page = assemblePage(
      observation(PLAIN_PAGE, {
        frame: {
          ...SOUND_FRAME,
          issues: [
            { path: "root0", key: "invalid_sketch" },
            { path: "root1", key: "unknown_block" },
          ],
          components: { root1: "Mystery" },
        },
      }),
      SHOWN,
    );

    expect(page.sketches.map(({ problem }) => problem)).to.deep.equal([
      "refused",
    ]);
    expect(page.blocks).to.deep.equal([
      {
        path: "root1",
        component: "Mystery",
        state: "issue",
        issue: "unknown_block",
      },
    ]);
  });
});

describe("[unit] mockup_verify console and requests", () => {
  it("folds a console warning logged many times into one entry with its count, and cuts its text to 300 characters (fails a flood of one line per message)", () => {
    const flood = Array.from({ length: 40 }, () => ({
      level: "warning" as const,
      text: "[intlify] Not found 'dms.x' key in 'en' locale messages.",
    }));
    const long = { level: "error" as const, text: "e".repeat(900) };
    const page = assemblePage(
      observation(PLAIN_PAGE, { console: [...flood, long, ...flood] }),
      SHOWN,
    );

    expect(page.console).to.have.lengthOf(2);
    expect(page.console[0]).to.deep.equal({
      level: "warning",
      text: "[intlify] Not found 'dms.x' key in 'en' locale messages.",
      count: 80,
    });
    expect(page.console[1]?.text).to.have.lengthOf(300);
    expect(page.failures[0]).to.include("(×80)");
  });

  it("shows a failed request of the dashboard by its path and any other origin as `other origin` (fails a report that leaks a query or a foreign URL)", () => {
    const page = assemblePage(
      observation(PLAIN_PAGE, {
        requests: [
          { method: "GET", url: `${ORIGIN}/api/orders?id=42`, status: 404 },
          { method: "GET", url: "https://cdn.example.com/x.png" },
        ],
      }),
      SHOWN,
    );

    expect(page.failedRequests).to.deep.equal([
      { method: "GET", url: "/api/orders", status: 404 },
      { method: "GET", url: "other origin" },
    ]);
  });

  it("keeps only the error class of a console error, shows no request path and withholds the screenshot of a page that draws real blocks under structure-only (fails a report that quotes a server answer)", () => {
    const restricted = { origin: ORIGIN, restricted: true };
    const page = assemblePage(
      observation(PLAIN_PAGE, {
        console: [
          { level: "error", text: "TypeError: Cannot read 'Alice Martin'" },
          { level: "warning", text: "row Alice Martin is stale" },
        ],
        requests: [
          { method: "GET", url: `${ORIGIN}/api/users/42`, status: 500 },
        ],
      }),
      restricted,
    );

    expect(page.console.map(({ text }) => text)).to.deep.equal([
      "TypeError",
      "console warning",
    ]);
    expect(page.failedRequests[0]?.url).to.equal("/…");
    expect(JSON.stringify(page)).to.not.include("Alice");
    expect(
      withheldScreenshot(page, { single: true, restricted: true }),
    ).to.match(/real blocks/);
  });
});

describe("[unit] mockup_verify verdict", () => {
  it("attaches the screenshot of the one page asked for, and of a page with a finding among many, and names why it keeps back the others (fails a run that shoots every page)", () => {
    const clean = assemblePage(observation(PLAIN_PAGE), SHOWN);
    const broken = assemblePage(
      observation(PLAIN_PAGE, {
        console: [{ level: "error", text: "Error: boom" }],
      }),
      SHOWN,
    );
    const many = { single: false, restricted: false };

    expect(
      withheldScreenshot(clean, { single: true, restricted: false }),
    ).to.equal(undefined);
    expect(withheldScreenshot(clean, many)).to.equal("no finding");
    expect(withheldScreenshot(broken, many)).to.equal(undefined);
  });

  it("is not ok for a contrast alert of severity error, ok for a warning, and not ok with a failure line when the Health panel could not be read (fails a report that ignores the design)", () => {
    const page = assemblePage(observation(PLAIN_PAGE), SHOWN);
    const alert = (severity: "error" | "warning") => ({
      severity,
      role: "primary",
      pair: "on-fill",
      message: "too pale",
    });

    expect(
      assembleReport("demo", { alerts: [alert("error")] }, [page]).ok,
    ).to.equal(false);
    expect(
      assembleReport("demo", { alerts: [alert("warning")] }, [page]).ok,
    ).to.equal(true);
    const unread = assembleReport("demo", { unreadable: "no menu" }, [page]);
    expect(unread.ok).to.equal(false);
    expect(unread.contrast).to.deep.equal([]);
    expect(unread.failures[0]).to.include("no menu");
  });
});

describe("[unit] mockup_verify frame probe", () => {
  afterEach(removeDom);

  it("reads the blocks that are not ok, the notices and the sketches of the preview, each at the layout path the probe marked (fails a probe that lists ok blocks or loses a notice's path)", () => {
    installDom(
      new JSDOM(`<!doctype html><body>
        <div data-page-verify-path="root0" data-dms-block="root0" data-dms-block-type="TableView" data-dms-block-state="empty"></div>
        <div data-dms-block="root1" data-dms-block-type="Chart" data-dms-block-state="ok"></div>
        <div data-page-verify-path="root2"><div data-dms-preview-issue="unknown_block"></div></div>
        <figure data-page-verify-path="root3" data-dms-preview-sketch></figure>
        <figure data-page-verify-path="root4" data-dms-preview-sketch><iframe data-dms-preview-sketch-frame></iframe></figure>
      </body>`),
    );

    const seen = observeFrame();

    expect(seen.states).to.deep.equal([
      { path: "root0", type: "TableView", state: "empty" },
    ]);
    expect(seen.issues).to.deep.equal([
      { path: "root2", key: "unknown_block" },
    ]);
    expect(seen.sketches).to.deep.equal([
      { path: "root3", frameHeight: null },
      { path: "root4", frameHeight: 0 },
    ]);
    expect(
      document.querySelector("iframe")?.getAttribute("data-page-verify-sketch"),
    ).to.equal("root4");
  });

  it("reports a block whose content is wider than it, and not one that scrolls on purpose (fails a probe that flags every table with a scroller)", () => {
    const dom = new JSDOM(`<!doctype html><body>
        <section id="wide" data-page-verify-path="root0"></section>
        <section id="scroll" data-page-verify-path="root1" style="overflow-x: auto"></section>
        <section id="fits" data-page-verify-path="root2"></section>
      </body>`);
    installDom(dom);
    const sizes = { wide: [500, 300], scroll: [900, 300], fits: [300, 300] };
    for (const [id, [scrollWidth, clientWidth]] of Object.entries(sizes)) {
      const element = dom.window.document.getElementById(id);
      Object.defineProperty(element, "scrollWidth", { value: scrollWidth });
      Object.defineProperty(element, "clientWidth", { value: clientWidth });
    }

    expect(observeFrame().overflow).to.deep.equal([
      { path: "root0", overflowPx: 200 },
    ]);
  });

  it("calls a sketch document empty until it holds text, an image or a box with a size (fails a check that counts markup as content)", () => {
    const dom = new JSDOM(
      "<!doctype html><body><div><span></span></div></body>",
    );
    installDom(dom);
    expect(drawsContent()).to.equal(false);

    dom.window.document.body.innerHTML = "<p> Hello </p>";
    expect(drawsContent()).to.equal(true);

    dom.window.document.body.innerHTML = '<img alt="">';
    expect(drawsContent()).to.equal(true);

    dom.window.document.body.innerHTML = "<div></div>";
    const box = dom.window.document.querySelector("div");
    Object.defineProperty(box, "getBoundingClientRect", {
      value: () => ({ width: 40, height: 40 }),
    });
    expect(drawsContent()).to.equal(true);
  });

  it("reads the contrast findings of the open Health panel by severity, role, pair and message, and no other finding (fails a read of the spec's warnings as contrast)", () => {
    installDom(
      new JSDOM(`<!doctype html><body>
        <li data-dms-health-finding="contrast" data-dms-health-severity="error" data-dms-health-role="primary" data-dms-health-pair="on-fill">
          <p data-dms-health-message>
            Text on  primary is 2.1:1,
            below 4.5:1
          </p>
        </li>
        <li data-dms-health-finding="spec-warning" data-dms-health-severity="warning"><p data-dms-health-message>key "to"</p></li>
        <li data-dms-health-finding="contrast" data-dms-health-severity="notice" data-dms-health-role="x" data-dms-health-pair="y"><p data-dms-health-message>m</p></li>
      </body>`),
    );

    expect(contrastAlerts(readContrastFindings())).to.deep.equal([
      {
        severity: "error",
        role: "primary",
        pair: "on-fill",
        message: "Text on primary is 2.1:1, below 4.5:1",
      },
    ]);
  });
});

describe("[unit] mockup_verify contrast", () => {
  const health = (findings: string) =>
    readContrast(
      domPage({
        content: `<button data-dms-mockup-more></button><button data-dms-mockup-health></button><ul data-dms-mockup-health-panel>${findings}</ul>`,
      }),
    );

  it("says the contrast could not be read when the design system did not load (fails when a design that does not compile reads as one with no alert)", async () => {
    expect(
      await health(
        '<li data-dms-health-finding="design-problem" data-dms-health-severity="error"><p data-dms-health-message>tokens.json does not compile</p></li>',
      ),
    ).to.deep.equal({ unreadable: "tokens.json does not compile" });
  });

  it("reads no alert from a panel that lists none", async () => {
    expect(await health("")).to.deep.equal({ alerts: [] });
  });
});

describe("[unit] mockup_verify tool", () => {
  useWorkspace();

  const verify = mockupTool("mockup_verify");
  const verifier = /mockup-verify[\\/]run\.js$/;
  const verifierLoaded = () =>
    Object.keys(require.cache).some((file) => verifier.test(file));

  it("is a read tool, so MCP mode serves it without the builder's confirmation (fails a tool declared as a write)", () => {
    expect(verify.effect).to.equal("read");
  });

  it("refuses a page id the spec lacks, naming the ids it has, before any browser is launched (fails a tool that starts Chromium first)", async () => {
    await mockupTool("mockup_write_spec").call({
      mockup: NAME,
      spec: {
        version: 1,
        pages: [
          { id: "home", title: "Home", tree: [] },
          { id: "orders", title: "Orders", tree: [] },
        ],
      },
    });

    const { text, isError } = await run(verify, { name: NAME, page: "nope" });

    expect(isError).to.equal(true);
    expect(text).to.include('no page "nope"');
    expect(text).to.include("home, orders");
    expect(verifierLoaded()).to.equal(false);
  });

  it("refuses an unknown mockup before any browser is launched (fails a tool that opens the Studio for a mockup that does not exist)", async () => {
    const { text, isError } = await run(verify, { name: `${NAME}-missing` });

    expect(isError).to.equal(true);
    expect(text).to.include("has no spec.json");
    expect(verifierLoaded()).to.equal(false);
  });

  it("refuses a name that is no mockup slug (fails a tool that skips withMockup)", async () => {
    const { isError } = await run(verify, { name: "../etc" });

    expect(isError).to.equal(true);
  });
});
