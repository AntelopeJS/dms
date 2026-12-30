import { createServer } from "node:http";
import { HTTPResult } from "@antelopejs/interface-api";
import { TABLE_VIEW_COMPONENT_NAME } from "@antelopejs/interface-dms/component-options/internal/page-layout";
import { assert, expect } from "chai";
import { z } from "zod";
import {
  signUserToken,
  verifiedSessionClaims,
} from "../../../implementations/dms-auth/services";
import {
  VISIBLE_PAGES_TTL_MS,
  VisiblePagesCache,
  visiblePages,
} from "../../../mcp/exclusions";
import { requestContextFixture } from "../../helpers/request-context";
import { userFixture } from "../../helpers/user-fixture";

const TENANT = "tenant-a";
const USER = "user-a";
const MAX_MEMBERS = 2;

function world() {
  const clock = { time: 0, version: 0 };
  let loads = 0;
  const cache = new VisiblePagesCache<number>(
    { now: () => clock.time, structure: () => clock.version },
    MAX_MEMBERS,
  );
  const read = (tenant = TENANT, user = USER) =>
    cache.get(tenant, user, async () => {
      loads += 1;
      return loads;
    });
  return { clock, read, loads: () => loads, cache };
}

describe("[unit] the Hide fields from AI page keeps what each member may open", () => {
  it("looks the pages up once while they stay fresh (fails if every request looks them up)", async () => {
    const { clock, read, loads } = world();
    expect(await read()).to.equal(1);
    clock.time = VISIBLE_PAGES_TTL_MS - 1;
    expect(await read()).to.equal(1);
    expect(loads()).to.equal(1);
  });

  it("looks them up again once the time to live is over (fails if a role change never reaches the page)", async () => {
    const { clock, read } = world();
    await read();
    clock.time = VISIBLE_PAGES_TTL_MS;
    expect(await read()).to.equal(2);
  });

  it("looks them up again as soon as a page is registered or removed (fails if a module reload waits for the time to live)", async () => {
    const { clock, read } = world();
    await read();
    clock.version += 1;
    expect(await read()).to.equal(2);
    expect(await read()).to.equal(2);
  });

  it("keeps one answer per member of each workspace (fails if one member reads another's pages)", async () => {
    const { read } = world();
    expect(await read(TENANT, USER)).to.equal(1);
    expect(await read(TENANT, "user-b")).to.equal(2);
    expect(await read("tenant-b", USER)).to.equal(3);
  });

  it("keeps no failed lookup (fails if one error is answered until the time to live is over)", async () => {
    const { clock, cache } = world();
    const failed = cache.get(TENANT, USER, () =>
      Promise.reject(new Error("layout unreadable")),
    );
    await failed.catch((error: unknown) => {
      expect(String(error)).to.include("layout unreadable");
    });
    clock.time = 1;
    expect(await cache.get(TENANT, USER, async () => 7)).to.equal(7);
  });

  it("forgets the least recently read member past its size (fails if the cache grows with every member)", async () => {
    const { read } = world();
    await read(TENANT, "user-1");
    await read(TENANT, "user-2");
    await read(TENANT, "user-1");
    await read(TENANT, "user-3");
    expect(await read(TENANT, "user-1")).to.equal(1);
    expect(await read(TENANT, "user-2")).to.equal(4);
  });
});

const PortAddressSchema = z.object({ port: z.number() });

function makeCatalogUser(id: string) {
  return userFixture({
    _id: id,
    email: `${id}@example.test`,
    name: "Catalog Test",
    authKey: `auth-${id}`,
    isValidated: true,
    owner: true,
  });
}

async function expectHttpStatus<T>(
  run: () => Promise<T>,
  status: number,
): Promise<void> {
  try {
    await run();
  } catch (error) {
    assert.instanceOf(error, HTTPResult);
    expect(error.getStatus()).to.equal(status);
    return;
  }
  expect.fail(`Expected HTTPResult ${status}`);
}

async function startCatalogServer(seenAuth: string[]) {
  const server = createServer((req, res) => {
    if (req.headers.authorization !== undefined) {
      seenAuth.push(req.headers.authorization);
    }
    res.setHeader("content-type", "application/json");
    if (req.url === "/dms/sitelayout") {
      res.end(
        JSON.stringify({
          siteLayout: {
            pages: {
              orders: {
                fullSlug: "/orders",
                displayName: "Orders",
                layoutUrl: "/dms/pages/orders/pagelayout",
                hasAccess: true,
              },
              settings: {
                fullSlug: "/settings",
                displayName: "Settings",
                layoutUrl: "/dms/pages/settings/pagelayout",
                hasAccess: true,
              },
            },
          },
        }),
      );
      return;
    }
    if (req.url === "/dms/pages/orders/pagelayout") {
      res.end(
        JSON.stringify({
          components: {
            main: {
              componentName: TABLE_VIEW_COMPONENT_NAME,
              options: {
                location: "/api/orders",
                caption: "Orders",
                columns: [
                  { id: "total", accessorKey: "total", header: "Total" },
                ],
              },
            },
          },
        }),
      );
      return;
    }
    res.statusCode = 404;
    res.end("{}");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = PortAddressSchema.parse(server.address());
  const close = () =>
    new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  return { port, close };
}

describe("[unit] exclusions catalog reader", () => {
  it("refuses a request without a valid session bearer token with 401", async () => {
    const ctx = requestContextFixture();
    await expectHttpStatus(
      () => visiblePages(ctx, makeCatalogUser("catalog-unauth")),
      401,
    );
  });

  it("refuses a request without a TCP receiving origin with 421", async () => {
    const user = makeCatalogUser("catalog-no-origin");
    const ctx = requestContextFixture();
    const token = signUserToken(
      user,
      { tenantId: "default", sessionId: "sess-1" },
      3600,
    );
    ctx.rawRequest.headers.authorization = `Bearer ${token}`;
    await expectHttpStatus(() => visiblePages(ctx, user), 421);
  });

  it("reads visible project pages through the member reader without applying workspace exclusions", async () => {
    const user = makeCatalogUser("catalog-reader-user");
    const seenAuth: string[] = [];
    const { port, close } = await startCatalogServer(seenAuth);
    try {
      const ctx = requestContextFixture();
      const token = signUserToken(
        user,
        { tenantId: "default", sessionId: "sess-catalog" },
        3600,
      );
      ctx.rawRequest.headers.authorization = `Bearer ${token}`;
      Object.defineProperty(ctx.rawRequest.socket, "localAddress", {
        value: "127.0.0.1",
      });
      Object.defineProperty(ctx.rawRequest.socket, "localPort", {
        value: port,
      });

      const pages = await visiblePages(ctx, user);

      expect(pages).to.have.length(1);
      expect(pages[0].page.path).to.equal("/orders");
      expect(pages[0].tables).to.have.length(1);
      expect(pages[0].tables[0].location).to.equal("/api/orders");
      expect(pages[0].tables[0].columns.map((c) => c.field)).to.deep.equal([
        "total",
      ]);
      expect(seenAuth).to.have.length(2);
      for (const header of seenAuth) {
        const claims = verifiedSessionClaims(header.replace(/^Bearer /, ""));
        expect(claims?.sessionId).to.equal("sess-catalog");
      }
    } finally {
      await close();
    }
  });
});
