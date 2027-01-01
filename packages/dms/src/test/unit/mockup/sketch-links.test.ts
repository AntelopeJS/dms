import { expect } from "chai";
import { z } from "zod";
import {
  type CompiledSpec,
  compileSpec,
  type Json,
  type JsonObject,
} from "../../../mockup";
import { sketchRefusals } from "../../../mockup/sketch";
import { agentText } from "../../helpers/mockup";
import { DEMO, parsed } from "../../helpers/mockup-issues";

const ORDERS = [
  { _id: "o1", customer: "Acme" },
  { _id: "o2", customer: "Brightline" },
];

function compile(pages: Json[]): CompiledSpec {
  return compileSpec(DEMO, parsed({ version: 1, pages }));
}

function sketchPage(id: string, html: string, extra: JsonObject = {}): Json {
  return {
    id,
    title: id,
    ...extra,
    tree: [{ type: "sketch", options: { html } }],
  };
}

const page = (id: string, extra: JsonObject = {}): JsonObject => ({
  id,
  title: id,
  ...extra,
  tree: [],
});

const sketchOptionsSchema = z.object({ html: z.string() }).passthrough();

function drawnHtml(compiled: CompiledSpec, index = 0): string {
  return sketchOptionsSchema.parse(compiled.pages[index].tree[0].options).html;
}

const issuePaths = (compiled: CompiledSpec) =>
  compiled.issues.map((issue) => issue.path);

describe("[unit] mockup sketch links", () => {
  it("draws a page:<id> link to the viewer's URL of that page, opened in the window holding the dashboard, and lists the page among the page's links (fails when the link is kept, refused or left in the frame)", () => {
    const compiled = compile([
      sketchPage(
        "home",
        '<a class="cta" href="page:orders">Orders</a><a href="#top">Top</a>',
      ),
      page("orders"),
    ]);

    expect(compiled.issues).to.deep.equal([]);
    expect(drawnHtml(compiled)).to.equal(
      '<a href="/studio/demo?page=orders" target="_top" class="cta">Orders</a><a href="#top">Top</a>',
    );
    expect(compiled.pages[0].links).to.deep.equal(["orders"]);
  });

  it("passes the row on screen, as a route token, only to a sub-page of the page that takes a row too (fails when every link or none carries it)", () => {
    const compiled = compile([
      { ...page("orders"), fixtures: { orders: ORDERS } },
      sketchPage(
        "order",
        '<a href="page:order-edit">Edit</a><a href="page:orders">Back</a>',
        { parent: "orders", route: ":id" },
      ),
      page("order-edit", { parent: "order", route: ":id" }),
    ]);

    expect(compiled.issues).to.deep.equal([]);
    expect(drawnHtml(compiled, 1)).to.equal(
      '<a href="/studio/demo?page=order-edit&amp;record={{params.id}}" target="_top">Edit</a><a href="/studio/demo?page=orders" target="_top">Back</a>',
    );
  });

  it("reports a link to a page the spec lacks at the sketch's html, naming the pages, and still draws it (fails when it is dropped silently)", () => {
    const compiled = compile([
      sketchPage("home", '<a href="page:missing">Gone</a>'),
    ]);

    expect(agentText(compiled.issues)).to.deep.equal([
      {
        path: "/pages/0/tree/0/options/html",
        message: 'no page has the id "missing": the pages are home',
      },
    ]);
    expect(drawnHtml(compiled)).to.equal(
      '<a href="/studio/demo?page=missing" target="_top">Gone</a>',
    );
    expect(compiled.pages[0].links).to.deep.equal([]);
  });

  it("refuses any other link: a site, a viewer URL written by hand, an id that is no page id, a target of its own, and a page link on an SVG <a> (fails when one is drawn)", () => {
    const sketches = [
      '<a href="https://example.com">x</a>',
      '<a href="/studio/demo?page=orders">x</a>',
      '<a href="page:Not An Id">x</a>',
      '<a href="page:orders" target="_blank">x</a>',
      '<svg><a href="page:orders"><text>x</text></a></svg>',
    ];
    const compiled = compile([
      ...sketches.map((html, index) => sketchPage(`p${index}`, html)),
      page("orders"),
    ]);

    expect(issuePaths(compiled)).to.deep.equal(
      sketches.map((_, index) => `/pages/${index}/tree/0/options/html`),
    );
    expect(
      sketches.map((_, index) => drawnHtml(compiled, index)),
    ).to.deep.equal(sketches.map(() => ""));
  });

  it("keeps refusing a page: link where no page links are taken, as the block preview tool checks a sketch (fails when every check takes them)", () => {
    expect(
      sketchRefusals({ html: '<a href="page:orders">x</a>' }),
    ).to.deep.equal(["a href on <a> that is not an #anchor"]);
  });

  it("refuses a script, an event handler and a javascript: URL in a sketch with page links, drawing none of it (fails when a linked sketch skips the check)", () => {
    const sketches = [
      '<a href="page:orders">x</a><script>alert(1)</script>',
      '<a href="page:orders" onclick="alert(1)">x</a>',
      '<a href="javascript:alert(1)">x</a><a href="page:orders">y</a>',
    ];
    const compiled = compile([
      ...sketches.map((html, index) => sketchPage(`p${index}`, html)),
      page("orders"),
    ]);

    expect(issuePaths(compiled)).to.deep.equal(
      sketches.map((_, index) => `/pages/${index}/tree/0/options/html`),
    );
    expect(
      sketches.map((_, index) => drawnHtml(compiled, index)),
    ).to.deep.equal(sketches.map(() => ""));
  });
});

describe("[unit] mockup sketch checks kept across compiles", () => {
  it("draws a sketch an earlier compile checked with the links of the spec it is compiled in now (fails when a compile reuses a check by the sketch's text alone)", () => {
    const html = '<a href="page:order-edit">Edit this order</a>';
    const spec = (editTakesRow: boolean) =>
      compile([
        { ...page("orders"), fixtures: { orders: ORDERS } },
        sketchPage("order", html, { parent: "orders", route: ":id" }),
        editTakesRow
          ? page("order-edit", { parent: "order", route: ":id" })
          : page("order-edit"),
      ]);

    expect(drawnHtml(spec(false), 1)).to.equal(
      '<a href="/studio/demo?page=order-edit" target="_top">Edit this order</a>',
    );
    expect(drawnHtml(spec(true), 1)).to.equal(
      '<a href="/studio/demo?page=order-edit&amp;record={{params.id}}" target="_top">Edit this order</a>',
    );
  });

  it("refuses a sketch an earlier compile refused again, at its new place, beside a sketch that changed (fails when a kept check drops its refusals or reports them where the sketch sat)", () => {
    const refused = '<a href="https://example.com/kept">x</a>';
    const first = compile([
      sketchPage("kept", refused),
      sketchPage("edited", "<p>Fine</p>"),
    ]);
    const second = compile([
      page("inserted"),
      sketchPage("kept", refused),
      sketchPage("edited", "<p>Fine</p><script>alert(1)</script>"),
    ]);

    const href =
      "a sketch is static HTML and CSS, so it may not hold a href on <a> that is not an #anchor or a page:<id> link";
    expect(agentText(first.issues)).to.deep.equal([
      { path: "/pages/0/tree/0/options/html", message: href },
    ]);
    expect(agentText(second.issues)).to.deep.equal([
      { path: "/pages/1/tree/0/options/html", message: href },
      {
        path: "/pages/2/tree/0/options/html",
        message:
          "a sketch is static HTML and CSS, so it may not hold a <script> element",
      },
    ]);
    expect([drawnHtml(second, 1), drawnHtml(second, 2)]).to.deep.equal([
      "",
      "",
    ]);
  });
});
