import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import {
  type DrawnWith,
  localFrontendDigest,
  pageKeys,
} from "../../../mcp/mockup-export";
import type { MockupVersion } from "../../../mockup";
import {
  AddFrontendModule,
  removeFrontendModulesUnder,
} from "../../../store/frontend";
import type { RegisteredPage } from "../../../types";

const TARGETS = [
  { id: "orders", hasBlocks: true },
  { id: "order", hasBlocks: true },
];

const BILLING = "settings.workspace.billing";

/** The billing page the project registers, whose one block reads `plan`, under the title `title`. */
function billingPage(plan: string, title = "Billing"): RegisteredPage {
  return {
    id: BILLING,
    title,
    api: "/dms/pages/billing",
    components: [
      { id: "plan", componentName: "DmsKpiCard", options: { title: plan } },
    ],
  };
}

const DRAWN_WITH: DrawnWith = {
  tenant: undefined,
  dms: "1.4.0",
  installed: ["saas@2.0.0", "mailing@1.1.0"],
  served: {
    live: new Map([[BILLING, billingPage("Pro")]]),
    shown: { settings: null, modulePages: [], moduleComponents: [] },
    frontend: "a".repeat(40),
    modules: 0,
  },
  owner: { language: "en" },
  zone: "UTC",
};

/** A list of orders with its rows, and the detail sub-page that reads them, as a sub-page reads the fixtures of its ancestors. */
function shop(
  customer: string,
  caption = "Order",
  title = "Orders",
): Pick<MockupVersion, "spec"> {
  return {
    spec: {
      version: 1,
      title: "Shop",
      pages: [
        {
          id: "orders",
          title,
          fixtures: { orders: [{ id: "1", customer, total: 10 }] },
          tree: [
            { type: "TableView", options: { fetchUrl: "fixture:orders" } },
          ],
        },
        {
          id: "order",
          title: "Order",
          parent: "orders",
          route: ":id",
          tree: [
            {
              type: "ResourceForm",
              options: { fetchUrl: "fixture:orders", caption },
            },
          ],
        },
      ],
    },
  };
}

/** A version whose pages use a composition and a design, which a change below moves one at a time. */
const BASE: Pick<MockupVersion, "spec" | "uses" | "design"> = {
  ...shop("Anna"),
  uses: { "order-card": { seq: 1, definition: { type: "Card" } } },
  design: { system: "clean", seq: 3 },
};
/** Each change every page of {@link BASE} shows, as the version and what it is drawn with after it. */
const EVERY_PAGE_CHANGES = {
  menu: {
    version: { ...BASE, ...shop("Anna", "Order", "All orders") },
    drawnWith: DRAWN_WITH,
  },
  composition: {
    version: {
      ...BASE,
      uses: { "order-card": { seq: 2, definition: { type: "Panel" } } },
    },
    drawnWith: DRAWN_WITH,
  },
  design: {
    version: { ...BASE, design: { system: "clean", seq: 4 } },
    drawnWith: DRAWN_WITH,
  },
  "spec modules": {
    version: { ...BASE, spec: { ...BASE.spec, modules: ["saas"] } },
    drawnWith: DRAWN_WITH,
  },
  "installed module": {
    version: BASE,
    drawnWith: {
      ...DRAWN_WITH,
      installed: ["saas@2.1.0", "mailing@1.1.0"],
    },
  },
  dms: { version: BASE, drawnWith: { ...DRAWN_WITH, dms: "1.5.0" } },
  tenant: { version: BASE, drawnWith: { ...DRAWN_WITH, tenant: "acme" } },
  "owner's language": {
    version: BASE,
    drawnWith: {
      ...DRAWN_WITH,
      owner: { ...DRAWN_WITH.owner, language: "fr" },
    },
  },
  "owner's time zone": {
    version: BASE,
    drawnWith: {
      ...DRAWN_WITH,
      owner: { ...DRAWN_WITH.owner, timeZone: "Europe/Brussels" },
    },
  },
  "machine's time zone": {
    version: BASE,
    drawnWith: { ...DRAWN_WITH, zone: "America/New_York" },
  },
  "project's settings": {
    version: BASE,
    drawnWith: {
      ...DRAWN_WITH,
      served: {
        ...DRAWN_WITH.served,
        shown: { ...DRAWN_WITH.served.shown, settings: { sections: [] } },
      },
    },
  },
  "local frontend code": {
    version: BASE,
    drawnWith: {
      ...DRAWN_WITH,
      served: { ...DRAWN_WITH.served, frontend: "b".repeat(40) },
    },
  },
};

describe("[unit] the views of a mockup's versions: page keys", () => {
  it("gives a sub-page a new key when its parent's rows change, and keeps a page's key when only another page's tree changed (fails when a page's fixtures count for that page alone, so its detail page keeps an old picture, or when one page's tree redraws every page)", () => {
    const before = pageKeys(shop("Anna"), TARGETS, DRAWN_WITH);
    const rows = pageKeys(shop("Ben"), TARGETS, DRAWN_WITH);
    const tree = pageKeys(shop("Anna", "Details"), TARGETS, DRAWN_WITH);

    expect({
      orderAfterRows: rows.get("order") === before.get("order"),
      ordersAfterTree: tree.get("orders") === before.get("orders"),
      orderAfterTree: tree.get("order") === before.get("order"),
    }).to.deep.equal({
      orderAfterRows: false,
      ordersAfterTree: true,
      orderAfterTree: false,
    });
  });

  it("gives every page a new key when the menu, a composition, the design, a module, the DMS, the owner's language or region, the machine's time zone, the project's settings or its local frontend code changed, and the changed page alone a new key when only its own tree did (fails when one of them keeps an old picture, or a change to one page redraws the others)", () => {
    const before = pageKeys(BASE, TARGETS, DRAWN_WITH);
    const same = pageKeys(BASE, TARGETS, {
      ...DRAWN_WITH,
      installed: [...DRAWN_WITH.installed].reverse(),
    });

    expect(same).to.deep.equal(before);
    expect(
      Object.fromEntries(
        Object.entries(EVERY_PAGE_CHANGES).map(
          ([change, { version, drawnWith }]) => {
            const after = pageKeys(version, TARGETS, drawnWith);
            return [
              change,
              TARGETS.map(({ id }) => after.get(id) === before.get(id)),
            ];
          },
        ),
      ),
    ).to.deep.equal(
      Object.fromEntries(
        Object.keys(EVERY_PAGE_CHANGES).map((change) => [
          change,
          [false, false],
        ]),
      ),
    );
  });

  it("gives the pages that extend a page of the project a new key when that page's blocks or another page extending it changed, even while no module registers it, and every page one when its title did (fails when a page drawn on the project's real page keeps an old picture after that page was edited, when the pages extending a page no module registers are keyed alone, or an edit of it redraws the pages that do not extend it)", () => {
    const targets = [...TARGETS, { id: "billing", hasBlocks: true }];
    const { spec } = shop("Anna");
    const extending = (tree: string): Pick<MockupVersion, "spec"> => ({
      spec: {
        ...spec,
        pages: [
          ...(Array.isArray(spec.pages) ? spec.pages : []),
          { id: "billing", title: "Billing", extends: BILLING },
          {
            id: "billing-notice",
            title: "Notice",
            extends: BILLING,
            tree: [{ type: "Alert", options: { title: tree } }],
          },
        ],
      },
    });
    const served = (page: RegisteredPage): DrawnWith => ({
      ...DRAWN_WITH,
      served: { ...DRAWN_WITH.served, live: new Map([[BILLING, page]]) },
    });
    const before = pageKeys(extending("Due"), targets, DRAWN_WITH);
    const same = (after: Map<string, string>, than = before) =>
      targets.map(({ id }) => after.get(id) === than.get(id));
    const unregistered: DrawnWith = {
      ...DRAWN_WITH,
      served: { ...DRAWN_WITH.served, live: new Map() },
    };

    expect({
      blocks: same(
        pageKeys(extending("Due"), targets, served(billingPage("Team"))),
      ),
      notice: same(pageKeys(extending("Paid"), targets, DRAWN_WITH)),
      unregistered: same(
        pageKeys(extending("Paid"), targets, unregistered),
        pageKeys(extending("Due"), targets, unregistered),
      ),
      title: same(
        pageKeys(
          extending("Due"),
          targets,
          served(billingPage("Pro", "Plans")),
        ),
      ),
    }).to.deep.equal({
      blocks: [true, true, false],
      notice: [true, true, false],
      unregistered: [true, true, false],
      title: [false, false, false],
    });
  });
});

describe("[unit] the views of a mockup's versions: local frontend code", () => {
  let root = "";
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-frontend-code-"));
  });
  afterEach(async () => {
    removeFrontendModulesUnder(root);
    await rm(root, { recursive: true, force: true });
  });

  it("changes when a file of a local module's layer changes to bytes of the same size, and not when an installed module's does (fails when the digest trusts a file's size alone, or counts a package whose version is in the key already)", async () => {
    const layer = async (folder: string, name: string) => {
      await mkdir(join(folder, "components"), { recursive: true });
      await writeFile(join(folder, "components", "Card.vue"), "<b>one</b>");
      AddFrontendModule({
        name,
        sourcePath: folder,
        renderer: { name: "vue", version: "3" },
      });
      return join(folder, "components", "Card.vue");
    };
    const local = await layer(join(root, "frontend-vue"), "shop-local");
    const installed = await layer(
      join(root, "node_modules", "shop-pkg", "frontend-vue"),
      "shop-installed",
    );
    const later = new Date(Date.now() + 60_000);
    const before = await localFrontendDigest();

    await writeFile(installed, "<b>two</b>");
    await utimes(installed, later, later);
    const afterInstalled = await localFrontendDigest();
    await writeFile(local, "<b>two</b>");
    await utimes(local, later, later);
    const afterLocal = await localFrontendDigest();

    expect({
      installed: afterInstalled === before,
      local: afterLocal === before,
    }).to.deep.equal({ installed: true, local: false });
  });
});
