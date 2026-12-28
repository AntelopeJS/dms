import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import {
  type JsonObject,
  jsonObjectSchema,
  MockupOwnerController,
} from "../../../mockup";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { createClient } from "../../helpers/http";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const ORDERS = [
  { id: "o1", tenantId: "acme", total: 10 },
  { id: "o2", tenantId: "nordic", total: 20 },
  { id: "o3", tenantId: "acme", total: 30 },
  { id: "o4", tenantId: "blue cargo", total: 40 },
];

const PEOPLE = [{ id: "u1", name: "Ada" }];

/** The mockup of the suites below, its revenue fixture holding `revenue`, its orders tenant-scoped unless `isScoped` is false. */
const specOf = (revenue: number, isScoped = true) => ({
  version: 1,
  fixtures: {
    tenants: [
      { id: "acme", name: "Acme" },
      { id: "nordic", name: "Nordic" },
      { id: "blue cargo", name: "Blue Cargo" },
    ],
  },
  entities: {
    orders: { tenantScoped: isScoped, fields: { total: { type: "number" } } },
    people: { fields: { name: { type: "string" } } },
  },
  pages: [
    {
      id: "orders",
      title: "Orders",
      fixtures: {
        orders: { entity: "orders", rows: ORDERS },
        people: { entity: "people", rows: PEOPLE },
        revenue: { value: revenue },
        unused: [{ id: "never-read" }],
      },
      tree: [
        {
          type: "TableView",
          options: {
            caption: "Orders",
            fetchUrl: "fixture:orders",
            rowIdKey: "id",
            columns: { total: { name: "Total", type: "number" } },
          },
        },
        {
          type: "KpiCard",
          options: { title: "Revenue", fetchUrl: "fixture:revenue" },
        },
        {
          type: "TableView",
          options: {
            caption: "People",
            fetchUrl: "fixture:people",
            rowIdKey: "id",
            columns: { name: { name: "Name", type: "string" } },
          },
        },
      ],
    },
    {
      id: "order",
      title: "Order",
      menu: false,
      parent: "orders",
      route: ":id",
      tree: [
        {
          type: "ResourceForm",
          options: {
            fetchUrl: "fixture:orders",
            fields: [{ id: "total", name: "Total", type: "number" }],
          },
        },
      ],
    },
    { id: "empty", title: "Empty", tree: [] },
  ],
});

const SPEC = specOf(9);
const PLAIN = `${BASE}/desk/pages`;
const ACME = `${BASE}/desk/tenants/acme/pages`;
const keyOf = (page: string, key: string, prefix = PLAIN) =>
  `${prefix}/${page}/fixtures/${key}`;
const NOT_THERE = { validateStatus: () => true };

const stateSchema = z.object({
  pages: z.array(z.object({ id: z.string(), fixtures: z.string().optional() })),
});

/** The batch a response holds. */
function batchOf(response: { data: unknown }): JsonObject {
  return jsonObjectSchema.parse(response.data);
}

/** The owner check every mockup route runs, as a property the test can swap. */
const ownerCheck: { assertOwner: () => Promise<void> } =
  MockupOwnerController.prototype;

/** Counts the owner checks the routes run until `restore` is called. */
function countOwnerChecks() {
  const original = ownerCheck.assertOwner;
  let count = 0;
  ownerCheck.assertOwner = function assertOwner(this: MockupOwnerController) {
    count += 1;
    return original.call(this);
  };
  return {
    count: () => count,
    restore: () => {
      ownerCheck.assertOwner = original;
    },
  };
}

describe("[unit] mockup fixture batch route: what a page's batch holds", () => {
  const served = serveMockupRoutes(JSON.stringify(SPEC));
  let owner: AxiosInstance;

  before(() => {
    ({ owner } = served());
  });

  it("answers the fixtures the page's tree names under their routes, and not the ones it never reads (fails when the batch holds every fixture of the page, or only the page's own)", async () => {
    const batch = await owner.get(`${PLAIN}/orders/fixtures`);

    expect(batch.status).to.equal(200);
    expect(batch.headers["content-type"]).to.include("application/json");
    expect(batchOf(batch)).to.deep.equal({
      [keyOf("orders", "orders")]: ORDERS,
      [keyOf("orders", "revenue")]: { value: 9 },
      [keyOf("orders", "people")]: PEOPLE,
    });
  });

  it("answers an ancestor's fixture to the sub-page that reads its rows one at a time (fails when the batch holds the page's own fixtures alone)", async () => {
    const batch = await owner.get(`${PLAIN}/order/fixtures`);

    expect(Object.keys(batchOf(batch))).to.deep.equal([
      keyOf("orders", "orders"),
    ]);
  });

  it("answers an empty batch to a page that reads no fixture, and 404 to a page the mockup lacks (fails when a page with no fixture answers 404 or another page's fixtures, or a page or mockup that does not exist answers 200)", async () => {
    const empty = await owner.get(`${PLAIN}/empty/fixtures`);
    const missing = await owner.get(`${PLAIN}/nowhere/fixtures`, NOT_THERE);
    const mockup = await owner.get(
      `${BASE}/other/pages/orders/fixtures`,
      NOT_THERE,
    );

    expect(batchOf(empty)).to.deep.equal({});
    expect(missing.status).to.equal(404);
    expect(mockup.status).to.equal(404);
  });

  it("answers the tenant's rows of a tenant-scoped entity under the tenant's routes, whatever the tenant id looks like (fails when the batch holds another tenant's rows, or keeps the plain routes under a tenant)", async () => {
    const acme = await owner.get(`${ACME}/orders/fixtures`);
    const spaced = await owner.get(
      `${BASE}/desk/tenants/${encodeURIComponent("blue cargo")}/pages/orders/fixtures`,
    );
    const spacedPrefix = `${BASE}/desk/tenants/blue%20cargo/pages`;

    expect(batchOf(acme)).to.deep.equal({
      [keyOf("orders", "orders", ACME)]: [ORDERS[0], ORDERS[2]],
      [keyOf("orders", "revenue", ACME)]: { value: 9 },
      [keyOf("orders", "people", ACME)]: PEOPLE,
    });
    expect(
      batchOf(spaced)[keyOf("orders", "orders", spacedPrefix)],
    ).to.deep.equal([ORDERS[3]]);
  });
});

describe("[unit] mockup fixture batch route: the ETag and who may read it", () => {
  const served = serveMockupRoutes(JSON.stringify(SPEC));
  let owner: AxiosInstance;

  before(() => {
    ({ owner } = served());
  });

  it("sends a strong ETag and answers 304 with no body to a request that lists it, and 200 to one that lists another and 304 to `*` (fails when the route ignores If-None-Match, reads `*` as a tag, or sends a weak tag)", async () => {
    const first = await owner.get(`${PLAIN}/orders/fixtures`);
    const etag = String(first.headers.etag);
    const ifNoneMatch = (value: string) => ({
      headers: { "If-None-Match": value },
      ...NOT_THERE,
    });
    const again = await owner.get(
      `${PLAIN}/orders/fixtures`,
      ifNoneMatch(etag),
    );
    const listed = await owner.get(
      `${PLAIN}/orders/fixtures`,
      ifNoneMatch(`"other", W/${etag}`),
    );
    const stale = await owner.get(
      `${PLAIN}/orders/fixtures`,
      ifNoneMatch('"stale"'),
    );
    const any = await owner.get(`${PLAIN}/orders/fixtures`, ifNoneMatch("*"));

    expect(etag).to.match(/^"[^"]+"$/);
    expect(first.headers["cache-control"]).to.equal("private, no-cache");
    expect(again.status).to.equal(304);
    expect(again.data).to.equal("");
    expect(again.headers.etag).to.equal(etag);
    expect(listed.status).to.equal(304);
    expect(stale.status).to.equal(200);
    expect(any.status).to.equal(304);
    expect(batchOf(stale)).to.deep.equal(batchOf(first));
  });

  it("changes the ETag with the fixtures and keeps it while they stay (fails when the tag comes from the revision, or never changes)", async () => {
    const specFile = join(served().dir, "mockups", "desk", "spec.json");
    const before = await owner.get(`${PLAIN}/orders/fixtures`);
    const sameRevision = await owner.get(`${PLAIN}/orders/fixtures`);
    await writeFile(specFile, JSON.stringify(specOf(10)));
    const after = await owner.get(`${PLAIN}/orders/fixtures`);
    await writeFile(specFile, JSON.stringify(SPEC));
    const restored = await owner.get(`${PLAIN}/orders/fixtures`);

    expect(sameRevision.headers.etag).to.equal(before.headers.etag);
    expect(after.headers.etag).to.not.equal(before.headers.etag);
    expect(batchOf(after)[keyOf("orders", "revenue")]).to.deep.equal({
      value: 10,
    });
    expect(restored.headers.etag).to.equal(before.headers.etag);
  });

  it("names the batch route on each page of the state that reads a fixture, versioned by the batch's digest, and on no other (fails when the state omits it, or versions it by the revision)", async () => {
    const specFile = join(served().dir, "mockups", "desk", "spec.json");
    const routes = async () => {
      const state = stateSchema.parse((await owner.get(`${BASE}/desk`)).data);
      return Object.fromEntries(
        state.pages.map((page) => [page.id, page.fixtures]),
      );
    };
    const before = await routes();
    const batch = await owner.get(`${PLAIN}/orders/fixtures`);
    await writeFile(specFile, JSON.stringify(specOf(10)));
    const changed = await routes();
    await writeFile(specFile, JSON.stringify(specOf(9)));
    const restored = await routes();
    const digest = String(batch.headers.etag).replaceAll('"', "");

    expect(before.orders).to.match(
      new RegExp(`^${PLAIN}/orders/fixtures\\?v=${digest}\\.\\S+$`),
    );
    expect(before.order).to.match(/^\S+\/order\/fixtures\?v=\S+$/);
    expect(before.empty).to.equal(undefined);
    expect(changed.orders).to.not.equal(before.orders);
    expect(changed.order).to.equal(before.order);
    expect(restored).to.deep.equal(before);
  });

  it("runs the owner check once for a batch of three fixtures (fails when the batch asks for each fixture on its own and checks the owner each time)", async () => {
    const checks = countOwnerChecks();
    try {
      const batch = await owner.get(`${PLAIN}/orders/fixtures`);

      expect(Object.keys(batchOf(batch))).to.have.length(3);
      expect(checks.count()).to.equal(1);
    } finally {
      checks.restore();
    }
  });

  it("refuses a caller with no session and a member who is not the platform owner, and sends them no fixture (fails when the batch skips the owner check)", async () => {
    const member = authorizedClient((await registerUser()).accessToken);
    const anonymous = await createClient().get(
      `${PLAIN}/orders/fixtures`,
      NOT_THERE,
    );
    const refused = await member.get(`${PLAIN}/orders/fixtures`, NOT_THERE);
    const tenant = await member.get(`${ACME}/orders/fixtures`, NOT_THERE);
    const conditional = await member.get(`${PLAIN}/orders/fixtures`, {
      headers: { "If-None-Match": '"anything"' },
      ...NOT_THERE,
    });

    expect(anonymous.status).to.equal(401);
    expect([refused.status, tenant.status, conditional.status]).to.deep.equal([
      403, 403, 403,
    ]);
    expect(JSON.stringify(refused.data)).to.not.include("never-read");
    expect(JSON.stringify(refused.data)).to.not.include("Ada");
  });
});

describe("[unit] mockup fixture batch route: the version of a page's batch route", () => {
  const served = serveMockupRoutes(JSON.stringify(SPEC));
  let owner: AxiosInstance;

  before(() => {
    ({ owner } = served());
  });

  it("moves the batch route of a page when an entity it reads becomes tenant-scoped, though the batch no tenant is given does not change, so a tenant's batch read at the old route is read again (fails when the version is the digest of the plain batch alone)", async () => {
    const specFile = join(served().dir, "mockups", "desk", "spec.json");
    const read = async () => {
      const state = stateSchema.parse((await owner.get(`${BASE}/desk`)).data);
      const page = (id: string) =>
        state.pages.find((candidate) => candidate.id === id)?.fixtures;
      const plain = await owner.get(`${PLAIN}/orders/fixtures`);
      const acme = batchOf(await owner.get(`${ACME}/orders/fixtures`));
      return {
        orders: page("orders"),
        order: page("order"),
        people: page("people"),
        plain: String(plain.headers.etag),
        acme: acme[keyOf("orders", "orders", ACME)],
      };
    };
    await writeFile(specFile, JSON.stringify(specOf(9, false)));
    const open = await read();
    await writeFile(specFile, JSON.stringify(SPEC));
    const scoped = await read();

    expect(scoped.plain).to.equal(open.plain);
    expect(open.acme).to.deep.equal(ORDERS);
    expect(scoped.acme).to.deep.equal([ORDERS[0], ORDERS[2]]);
    expect(scoped.orders).to.not.equal(open.orders);
    expect(scoped.order).to.not.equal(open.order);
    expect(scoped.people).to.equal(open.people);
  });
});

describe("[unit] mockup fixture batch route: the form pages the mockup draws for a table", () => {
  const { pages } = SPEC;
  const [orders] = pages;
  const [table] = orders.tree;
  const served = serveMockupRoutes(
    JSON.stringify({
      ...SPEC,
      pages: [
        {
          ...orders,
          tree: [
            {
              ...table,
              options: {
                ...table.options,
                rowActions: { add: true, edit: true, details: true },
                formContainer: { type: "page" },
              },
            },
          ],
        },
      ],
    }),
  );

  it("answers the batch the state names on every page, of the mockup now, under a tenant and at a version (fails when a page id holding a dot is refused, so the Studio shows no form page)", async () => {
    const { owner } = served();
    const listed = stateSchema.parse((await owner.get(`${BASE}/desk`)).data);
    await owner.get(`${BASE}/desk/history`);
    const old = z
      .object({ state: stateSchema })
      .parse((await owner.get(`${BASE}/desk/history/1`)).data).state;
    const routes = [...listed.pages, ...old.pages].map(
      ({ fixtures }) => fixtures ?? "",
    );
    const answers = await Promise.all(
      [...routes, `${ACME}/orders.tree-0.edit/fixtures`].map((route) =>
        owner.get(route, NOT_THERE),
      ),
    );
    const edit = answers.at(-1);

    expect(listed.pages.map(({ id }) => id)).to.deep.equal([
      "orders",
      "orders.tree-0.new",
      "orders.tree-0.edit",
      "orders.tree-0.view",
    ]);
    expect(routes.filter(Boolean)).to.have.length(8);
    expect(new Set(answers.map(({ status }) => status))).to.deep.equal(
      new Set([200]),
    );
    expect(edit && batchOf(edit)).to.deep.equal({
      [keyOf("orders", "orders", ACME)]: [ORDERS[0], ORDERS[2]],
    });
  });
});
