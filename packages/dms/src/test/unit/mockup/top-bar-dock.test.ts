import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { ListBlockTypes } from "@antelopejs/interface-dms/base/block-types";
import { z } from "zod";
import {
  buildMockupSchema,
  compileSpec,
  type Json,
  type JsonObject,
  MockupStore,
} from "../../../mockup";
import { DEMO, parsed, refused } from "../../helpers/mockup-issues";

const INBOX: JsonObject = {
  id: "inbox",
  icon: "i-ph-tray",
  label: "Inbox",
  badge: 3,
  target: { type: "page", url: "page:home" },
};

const HELP: JsonObject = {
  id: "help",
  icon: "i-ph-question",
  label: "Help",
  badge: "dot",
  popover: { html: "<p>Need help?</p>", css: "p { margin: 0; }" },
};

const SYNC: JsonObject = {
  id: "sync",
  icon: "i-ph-arrows-clockwise",
  label: "Sync status",
  badge: "dot",
  html: "<p>Synced</p>",
  css: "p { margin: 0; }",
};

const QUOTA: JsonObject = {
  id: "quota",
  icon: "i-ph-gauge",
  label: "Quota",
  html: "<p>80%</p>",
  height: 200,
  popover: { html: "<p>Upgrade</p>", height: 300 },
};

function specWith(topBar?: Json[], dock?: Json[]): JsonObject {
  return {
    version: 1,
    ...(topBar && { topBar: { actions: topBar } }),
    ...(dock && { dock: { widgets: dock } }),
    pages: [{ id: "home", title: "Home", tree: [] }],
  };
}

const compiled = (spec: JsonObject) => compileSpec(DEMO, parsed(spec));

const issuesOf = (spec: JsonObject): string[] =>
  refused(spec).map((issue) => issue.path);

const itemsSchema = z.object({
  required: z.array(z.string()),
  properties: z.record(z.string(), z.unknown()),
  oneOf: z.array(z.object({ required: z.array(z.string()) })).optional(),
});

const schemaSchema = z.object({
  properties: z.object({
    topBar: z.object({
      properties: z.object({ actions: z.object({ items: itemsSchema }) }),
    }),
    dock: z.object({
      properties: z.object({ widgets: z.object({ items: itemsSchema }) }),
    }),
  }),
});

describe("[unit] mockup top bar actions and dock widgets, compiled", () => {
  it("links each popover and dock card to a page of the spec (fails when one of them takes no page link)", () => {
    const html = '<a href="page:home">Home</a>';
    const { topBar, dock, issues } = compiled(
      specWith(
        [{ ...HELP, popover: { html } }],
        [{ ...SYNC, html, popover: { html } }],
      ),
    );

    expect(issues).to.deep.equal([]);
    const drawn = '<a href="/studio/demo?page=home" target="_top">Home</a>';
    expect([
      topBar?.actions[0]?.popover?.html,
      dock?.widgets[0]?.html,
      dock?.widgets[0]?.popover?.html,
    ]).to.deep.equal([drawn, drawn, drawn]);
  });

  it("compiles an action of each kind and a widget with and without a popover to the viewer's state, defaults applied (fails when a target stays a page: link, a default height is missing or the popover is dropped)", () => {
    const { topBar, dock, issues } = compiled(
      specWith([INBOX, HELP], [SYNC, QUOTA]),
    );

    expect(issues).to.deep.equal([]);
    expect(topBar).to.deep.equal({
      actions: [
        {
          id: "inbox",
          icon: "i-ph-tray",
          label: "Inbox",
          badge: 3,
          page: "home",
        },
        {
          id: "help",
          icon: "i-ph-question",
          label: "Help",
          badge: "dot",
          popover: {
            html: "<p>Need help?</p>",
            css: "p { margin: 0; }",
            height: 240,
          },
        },
      ],
    });
    expect(dock).to.deep.equal({
      widgets: [
        {
          id: "sync",
          icon: "i-ph-arrows-clockwise",
          label: "Sync status",
          badge: "dot",
          html: "<p>Synced</p>",
          css: "p { margin: 0; }",
          height: 120,
        },
        {
          id: "quota",
          icon: "i-ph-gauge",
          label: "Quota",
          html: "<p>80%</p>",
          height: 200,
          popover: { html: "<p>Upgrade</p>", height: 300 },
        },
      ],
    });
  });

  it("leaves the state without either part when the spec adds none or an empty list (fails when every mockup gets an empty top bar or dock)", () => {
    for (const spec of [specWith(), specWith([], [])]) {
      const { topBar, dock } = compiled(spec);
      expect(topBar).to.equal(undefined);
      expect(dock).to.equal(undefined);
    }
  });

  it("refuses markup a sketch may not hold at each sketch's field and draws none of it (fails when a script reaches a popover or a card)", () => {
    const { topBar, dock, issues } = compiled(
      specWith(
        [
          {
            ...HELP,
            popover: { html: "<p>Help</p><script>alert(1)</script>" },
          },
        ],
        [
          { ...SYNC, html: "<p>Synced</p><script>alert(1)</script>" },
          {
            ...QUOTA,
            popover: {
              html: "<p>Upgrade</p>",
              css: "p { background: url(https://example.com/x.png); }",
            },
          },
        ],
      ),
    );

    expect(issues.map((issue) => issue.path)).to.deep.equal([
      "/topBar/actions/0/popover/html",
      "/dock/widgets/0/html",
      "/dock/widgets/1/popover/css",
    ]);
    expect(topBar?.actions[0]?.popover?.html).to.equal("");
    expect(dock?.widgets[0]?.html).to.equal("");
    expect(dock?.widgets[0]?.css).to.equal(undefined);
    expect(dock?.widgets[1]?.popover?.css).to.equal(undefined);
    expect(dock?.widgets[1]?.html).to.equal("<p>80%</p>");
  });
});

describe("[unit] mockup top bar actions and dock widgets, refused", () => {
  it("refuses an id given twice in each list, at the second one (fails when two actions or two widgets may share an id)", () => {
    expect(issuesOf(specWith([INBOX, { ...HELP, id: "inbox" }]))).to.deep.equal(
      ["/topBar/actions/1/id"],
    );
    expect(
      issuesOf(specWith([], [SYNC, { ...QUOTA, id: "sync" }])),
    ).to.deep.equal(["/dock/widgets/1/id"]);
  });

  it("refuses an action with both a target and a popover, or with neither, at the action (fails when a click may do two things or nothing)", () => {
    const { target: _target, ...bare } = INBOX;
    expect(
      issuesOf(
        specWith([
          { ...INBOX, popover: { html: "<p>x</p>" } },
          { ...bare, id: "other" },
        ]),
      ),
    ).to.deep.equal(["/topBar/actions/0", "/topBar/actions/1"]);
  });

  it("reports a target naming no page at its url and keeps the page id (fails when a link to a missing page passes silently)", () => {
    const { topBar, issues } = compiled(
      specWith([{ ...INBOX, target: { type: "page", url: "page:missing" } }]),
    );

    expect(issues.map((issue) => issue.path)).to.deep.equal([
      "/topBar/actions/0/target/url",
    ]);
    expect(topBar?.actions[0]?.page).to.equal("missing");
  });

  it("refuses a height outside 80 to 600 on a popover and on a card (fails when the sidebar's 1200 limit is reused)", () => {
    expect(
      issuesOf(
        specWith(
          [{ ...HELP, popover: { html: "<p>x</p>", height: 601 } }],
          [{ ...SYNC, height: 79 }],
        ),
      ),
    ).to.deep.equal([
      "/topBar/actions/0/popover/height",
      "/dock/widgets/0/height",
    ]);
  });

  it("takes a count or a dot on an action and only a dot on a widget (fails when a widget takes a number, or an action refuses one)", () => {
    expect(issuesOf(specWith([{ ...INBOX, badge: 12 }, HELP]))).to.deep.equal(
      [],
    );
    expect(issuesOf(specWith([{ ...INBOX, badge: 0 }]))).to.deep.equal([
      "/topBar/actions/0/badge",
    ]);
    expect(issuesOf(specWith([], [{ ...SYNC, badge: 3 }]))).to.deep.equal([
      "/dock/widgets/0/badge",
    ]);
  });

  it("refuses an unknown field on an action, a widget and a popover (fails when the schemas are not strict)", () => {
    expect(
      issuesOf(specWith([{ ...INBOX, color: "red" }], [{ ...SYNC, order: 1 }])),
    ).to.deep.equal(["/topBar/actions/0", "/dock/widgets/0"]);
  });
});

describe("[unit] mockup top bar actions and dock widgets, described and stored", () => {
  it("describes both parts in the JSON Schema: required keys, property order and the target or popover choice", () => {
    const schema = schemaSchema.parse(buildMockupSchema(ListBlockTypes(), []));
    const action = schema.properties.topBar.properties.actions.items;
    const widget = schema.properties.dock.properties.widgets.items;

    expect(action.required).to.deep.equal(["id", "icon", "label"]);
    expect(Object.keys(action.properties)).to.deep.equal([
      "id",
      "icon",
      "label",
      "badge",
      "target",
      "popover",
    ]);
    expect(action.oneOf).to.deep.equal([
      { required: ["target"] },
      { required: ["popover"] },
    ]);
    expect(widget.required).to.deep.equal(["id", "icon", "label", "html"]);
    expect(Object.keys(widget.properties)).to.deep.equal([
      "id",
      "icon",
      "label",
      "badge",
      "html",
      "css",
      "height",
      "popover",
    ]);
  });

  describe("in the store", () => {
    let root: string;
    let store: MockupStore;

    beforeEach(async () => {
      root = await mkdtemp(join(tmpdir(), "dms-mockups-"));
      await mkdir(join(root, DEMO));
      await writeFile(
        join(root, DEMO, "spec.json"),
        JSON.stringify({
          ...specWith([INBOX, HELP], [SYNC]),
          sidebar: {
            widgets: [{ id: "plan", title: "Your plan", html: "<p>Pro</p>" }],
          },
        }),
      );
      store = new MockupStore(root);
    });

    afterEach(async () => {
      store.close();
      await rm(root, { recursive: true, force: true });
    });

    it("hands the chrome parts to the viewer, and keeps them while spec.json is unreadable (fails when the state has no sidebar, topBar or dock, or drops them on a broken spec)", async () => {
      const good = await store.state(DEMO);
      await writeFile(join(root, DEMO, "spec.json"), '{ "version": 1, ');
      const broken = await store.state(DEMO);

      expect(good?.sidebar?.widgets.map((widget) => widget.id)).to.deep.equal([
        "plan",
      ]);
      expect(good?.topBar?.actions.map((action) => action.id)).to.deep.equal([
        "inbox",
        "help",
      ]);
      expect(good?.dock?.widgets.map((widget) => widget.id)).to.deep.equal([
        "sync",
      ]);
      expect(broken?.sidebar).to.deep.equal(good?.sidebar);
      expect(broken?.topBar).to.deep.equal(good?.topBar);
      expect(broken?.dock).to.deep.equal(good?.dock);
    });
  });
});
