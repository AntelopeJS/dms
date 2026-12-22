import { AsyncLocalStorage } from "node:async_hooks";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import {
  type LayoutBannerContext,
  LayoutBannerVariant,
  RegisterLayoutBanner,
} from "@antelopejs/interface-dms/layout-banners";
import type { PageLayout } from "@antelopejs/interface-dms/page";
import {
  ApplyPermissionsResolvers,
  type PermissionsResolverFn,
  RegisterPermissionsResolver,
  internal as resolverInternal,
} from "@antelopejs/interface-dms/permissions-resolver";
import {
  CheckTenantAccess,
  RegisterTenantAccessGate,
  type TenantAccessGateFn,
  internal as gateInternal,
} from "@antelopejs/interface-dms/tenant-access";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { findUserByEmail } from "../helpers/fixtures";
import { createClient } from "../helpers/http";
import { sessionAccessToken } from "../helpers/session-token";

const PAGE = "base-notes";
const BLOCK = `${PAGE}.content`;
const PUBLIC_PAGE = "/auth";
const SECOND_TENANT = "page-access-second";
const OTHER_USER = "page-access-other-user";
const SUSPENDED = "page-access.suspended";
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;

const cleanups: Array<() => void> = [];

function unregisterChecks(): void {
  for (const cleanup of cleanups.splice(0)) cleanup();
}

function registerGate(
  gate: TenantAccessGateFn,
  id = "page-access-gate",
  order = 0,
): void {
  const info = { id, gate, order };
  RegisterTenantAccessGate(info);
  cleanups.push(() => gateInternal.RegisterTenantAccessGate.unregister(info));
}

function registerResolver(resolver: PermissionsResolverFn): void {
  const info = { id: "page-access-resolver", resolver, order: 0 };
  RegisterPermissionsResolver(info);
  cleanups.push(() =>
    resolverInternal.RegisterPermissionsResolver.unregister(info),
  );
}

type ModuleQuestion = (userId: string, tenantId: string) => Promise<void>;

async function askDuringPage(
  client: AxiosInstance,
  ask: ModuleQuestion,
): Promise<void> {
  let outcomes: Array<PromiseSettledResult<void>> = [];
  const unregister = RegisterLayoutBanner({
    key: "page-access-module",
    variant: LayoutBannerVariant.INFO,
    resolve: async ({ user, tenantId }: LayoutBannerContext) => {
      outcomes = await Promise.allSettled([ask(user?._id ?? "", tenantId)]);
      return undefined;
    },
  });
  try {
    const response = await openPage(client);
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  } finally {
    unregister();
  }
  expect(outcomes, "the module's answers").to.have.lengthOf(1);
  for (const outcome of outcomes) {
    if (outcome.status === "rejected") throw outcome.reason;
  }
}

interface PageBody {
  route: { hasAccess: boolean; displayName: string };
  layout: Pick<PageLayout, "components">;
}

function blocksOf({ layout }: PageBody): string[] {
  return Object.keys(layout.components).map((key) => `${PAGE}.${key}`);
}

function openPage(client: AxiosInstance, path = `/${PAGE}`) {
  return client.get<PageBody>("/dms/page", { params: { path } });
}

function meetingOf(count: number): () => Promise<void> {
  let arrived = 0;
  const { promise, resolve } = Promise.withResolvers<void>();
  return () => {
    arrived += 1;
    if (arrived >= count) resolve();
    return promise;
  };
}

async function memberHolding(permissions: string[]): Promise<RegisteredUser> {
  const [role] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
    name: `Holds ${permissions.join(", ")}`,
    permissions,
  });
  return registerUser({ roles_ids: [role] });
}

describe("[integration] the access checks of one page request", () => {
  beforeEach(resetDatabase);

  afterEach(unregisterChecks);

  it("asks a gate and a resolver once (fails when the layout or a menu badge evaluates them again)", async () => {
    const owner = authorizedClient(
      (await registerUser({ owner: true })).accessToken,
    );
    let gateCalls = 0;
    let resolverCalls = 0;
    registerGate(() => {
      gateCalls += 1;
      return { allowed: true };
    });
    registerResolver((_userId, _tenantId, current) => {
      resolverCalls += 1;
      return current;
    });

    const response = await openPage(owner);

    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    expect(response.data.route.hasAccess).to.equal(true);
    expect({ gateCalls, resolverCalls }).to.deep.equal({
      gateCalls: 1,
      resolverCalls: 1,
    });
  });
});

describe("[integration] the access checks of several page requests", () => {
  beforeEach(resetDatabase);

  afterEach(unregisterChecks);

  it("keeps the requests of three members apart while they run together (fails when one request reads the answers of another)", async () => {
    const [denied, granted, plain] = await Promise.all([
      registerUser(),
      registerUser(),
      registerUser(),
    ]);
    const allTogether = meetingOf(3);
    registerResolver(async (userId, _tenantId, current) => {
      await allTogether();
      return userId === granted.userId
        ? new Set([...current, PAGE, BLOCK])
        : current;
    });
    registerGate((userId) =>
      userId === denied.userId
        ? { allowed: false, code: SUSPENDED }
        : { allowed: true },
    );

    const [toDenied, toGranted, toPlain] = await Promise.all(
      [denied, granted, plain].map(({ accessToken }) =>
        openPage(authorizedClient(accessToken)),
      ),
    );

    expect(toDenied.status).to.equal(HTTP_FORBIDDEN);
    expect(toDenied.data).to.equal(SUSPENDED);
    expect(toGranted.data.route.hasAccess).to.equal(true);
    expect(blocksOf(toGranted.data)).to.deep.equal([BLOCK]);
    expect(toPlain.data.route.hasAccess).to.equal(false);
    expect(blocksOf(toPlain.data)).to.deep.equal([]);
  });

  it("keeps one member's two workspaces apart while they run together (fails when one request reads the answers of another)", async () => {
    const member = await registerUser();
    await GetModel(TenantMemberModel, SECOND_TENANT).insert({
      userId: member.userId,
      roleIds: [],
      isTenantOwner: false,
      invitedBy: null,
    });
    const secondToken = await sessionAccessToken(
      SECOND_TENANT,
      await findUserByEmail(member.email),
    );
    const bothTogether = meetingOf(2);
    registerResolver(async (_userId, tenantId, current) => {
      await bothTogether();
      return tenantId === DEFAULT_TENANT_ID
        ? new Set([...current, PAGE])
        : current;
    });
    let gateDeniesSecond = false;
    registerGate((_userId, tenantId) =>
      gateDeniesSecond && tenantId === SECOND_TENANT
        ? { allowed: false, code: SUSPENDED }
        : { allowed: true },
    );
    const openBoth = () =>
      Promise.all(
        [member.accessToken, secondToken].map((token) =>
          openPage(authorizedClient(token)),
        ),
      );

    const [first, second] = await openBoth();
    expect(first.data.route.hasAccess).to.equal(true);
    expect(second.data.route.hasAccess).to.equal(false);

    gateDeniesSecond = true;
    const [stillServed, suspended] = await openBoth();
    expect(stillServed.data.route.hasAccess).to.equal(true);
    expect(suspended.status).to.equal(HTTP_FORBIDDEN);
    expect(suspended.data).to.equal(SUSPENDED);
  });

  it("shows a changed subscription, plan and role on the next request (fails when an answer is kept between requests)", async () => {
    const client = authorizedClient((await memberHolding([PAGE])).accessToken);
    let suspended = false;
    let planIncludesPage = true;
    registerGate(() =>
      suspended ? { allowed: false, code: SUSPENDED } : { allowed: true },
    );
    registerResolver((_userId, _tenantId, current) =>
      planIncludesPage ? current : new Set(),
    );
    const hasAccess = async () => (await openPage(client)).data.route.hasAccess;

    expect(await hasAccess()).to.equal(true);
    suspended = true;
    expect((await openPage(client)).status).to.equal(HTTP_FORBIDDEN);
    suspended = false;
    planIncludesPage = false;
    expect(await hasAccess()).to.equal(false);
    planIncludesPage = true;
    expect(await hasAccess()).to.equal(true);

    const roles = GetModel(RoleModel, DEFAULT_TENANT_ID);
    const [role] = await roles.getAll();
    await roles.update(role._id, { permissions: [] });
    expect(await hasAccess()).to.equal(false);
  });

  it("fails the page of a gate or a resolver that throws, then serves the next (fails when a failure is swallowed or outlives its request)", async () => {
    const client = authorizedClient((await memberHolding([PAGE])).accessToken);
    let gateCalls = 0;
    let gateFails = true;
    let resolverFails = false;
    registerGate(() => {
      gateCalls += 1;
      if (gateFails) throw new Error("the subscription service is down");
      return { allowed: true };
    });
    registerResolver((_userId, _tenantId, current) => {
      if (resolverFails) throw new Error("the plan service is down");
      return current;
    });

    expect((await openPage(client)).status).to.equal(HTTP_SERVER_ERROR);
    expect(gateCalls).to.equal(1);

    gateFails = false;
    resolverFails = true;
    expect((await openPage(client)).status).to.equal(HTTP_SERVER_ERROR);

    resolverFails = false;
    expect((await openPage(client)).data.route.hasAccess).to.equal(true);
  });
});

describe("[integration] a module asking the access checks during a page request", () => {
  let client: AxiosInstance;

  beforeEach(async () => {
    await resetDatabase();
    client = authorizedClient((await memberHolding([PAGE])).accessToken);
  });

  afterEach(unregisterChecks);

  it("runs the resolvers of a role preview every time, apart from the member's own set (fails when a preview reads or leaves an answer)", async () => {
    let previews = 0;
    registerResolver((_userId, _tenantId, current, { preview }) => {
      if (preview) previews += 1;
      return new Set([...current, preview ? "previewed" : "own"]);
    });

    await askDuringPage(client, async (userId, tenantId) => {
      const role = new Set([PAGE]);
      const preview = { preview: { rolePermissions: role } };
      const ask = async (context: typeof preview | Record<never, never>) => [
        ...(await ApplyPermissionsResolvers(
          userId,
          tenantId,
          new Set(role),
          context,
        )),
      ];
      expect(await ask(preview)).to.deep.equal([PAGE, "previewed"]);
      expect(await ask({})).to.deep.equal([PAGE, "own"]);
      expect(await ask(preview)).to.deep.equal([PAGE, "previewed"]);
      expect(previews).to.equal(2);
    });
  });

  it("answers each user, tenant and base set on its own (fails when an answer is kept without one of them)", async () => {
    const asked = (userId: string | undefined, tenantId: string) =>
      `${userId} in ${tenantId}`;
    registerGate((userId, tenantId) =>
      tenantId === SECOND_TENANT || userId === OTHER_USER
        ? { allowed: false, code: asked(userId, tenantId) }
        : { allowed: true },
    );
    registerResolver(
      (userId, tenantId, current) =>
        new Set([...current, asked(userId, tenantId)]),
    );

    await askDuringPage(client, async (memberId) => {
      for (const userId of [memberId, OTHER_USER]) {
        expect(await CheckTenantAccess(userId, SECOND_TENANT)).to.deep.equal({
          allowed: false,
          code: asked(userId, SECOND_TENANT),
        });
        for (const tenantId of [DEFAULT_TENANT_ID, SECOND_TENANT]) {
          for (const permissions of [["a"], ["a", "b"], ["a,b"], []]) {
            const effective = await ApplyPermissionsResolvers(
              userId,
              tenantId,
              new Set(permissions),
              {},
            );
            expect([...effective]).to.deep.equal([
              ...permissions,
              asked(userId, tenantId),
            ]);
          }
        }
      }
      expect(await CheckTenantAccess(OTHER_USER, DEFAULT_TENANT_ID)).to.include(
        { code: asked(OTHER_USER, DEFAULT_TENANT_ID) },
      );
    });
  });

  it("hands each caller its own answer (fails when two callers share a Set or a denial)", async () => {
    registerGate((_userId, tenantId) =>
      tenantId === SECOND_TENANT
        ? { allowed: false, code: SUSPENDED }
        : { allowed: true },
    );

    await askDuringPage(client, async (userId, tenantId) => {
      const ask = (permissions = new Set(["a"])) =>
        ApplyPermissionsResolvers(userId, tenantId, permissions, {});
      const base = new Set(["a"]);
      const first = ask(base);
      base.add("*");
      (await first).add("*");
      (await ask()).add("*");
      expect([...(await ask())]).to.deep.equal(["a"]);

      const denied = { allowed: false, code: SUSPENDED };
      for (let caller = 0; caller < 3; caller++) {
        const answer = await CheckTenantAccess(userId, SECOND_TENANT);
        expect(answer).to.deep.equal(denied);
        Object.assign(answer, { allowed: true });
      }
    });
  });
});

describe("[integration] a module asking a check that fails, nests or outlives its page request", () => {
  let client: AxiosInstance;

  beforeEach(async () => {
    await resetDatabase();
    client = authorizedClient((await memberHolding([PAGE])).accessToken);
  });

  afterEach(unregisterChecks);

  it("asks a check that failed again (fails when a failure answers the next caller)", async () => {
    let failures = 1;
    registerGate((_userId, tenantId) => {
      if (tenantId === SECOND_TENANT && failures-- > 0) {
        throw new Error("the subscription service is down");
      }
      return { allowed: true };
    });

    await askDuringPage(client, async (userId) => {
      const refusal = await CheckTenantAccess(userId, SECOND_TENANT).catch(
        (error: unknown) => error,
      );
      expect(refusal).to.be.instanceOf(Error);
      expect(await CheckTenantAccess(userId, SECOND_TENANT)).to.deep.equal({
        allowed: true,
      });
    });
  });

  it("never serves what a resolver asked while it ran (fails when a check's own questions are kept)", async () => {
    const nestedAnswered = Promise.withResolvers<void>();
    const secondAnswered = Promise.withResolvers<void>();
    const base = ["page-access.nested"];
    let calls = 0;
    registerResolver(async (userId, tenantId, current) => {
      if (!current.has(base[0])) return current;
      calls += 1;
      if (calls === 2) return current;
      if (calls === 1) {
        await ApplyPermissionsResolvers(userId, tenantId, new Set(base), {});
        nestedAnswered.resolve();
        await secondAnswered.promise;
      }
      return new Set([...current, "completed"]);
    });

    await askDuringPage(client, async (userId, tenantId) => {
      const ask = () =>
        ApplyPermissionsResolvers(userId, tenantId, new Set(base), {});
      const first = ask();
      await nestedAnswered.promise;
      const second = await ask().finally(secondAnswered.resolve);
      expect([...second]).to.deep.equal([...base, "completed"]);
      expect([...(await first)]).to.deep.equal([...base, "completed"]);
    });
  });

  it("evaluates again for work that outlives its request (fails when a request's answers stay readable once it is served)", async () => {
    let suspended = false;
    registerGate(() =>
      suspended ? { allowed: false, code: SUSPENDED } : { allowed: true },
    );
    let askLater: () => ReturnType<typeof CheckTenantAccess> = () => {
      throw new Error("the page request never asked the module");
    };
    await askDuringPage(client, async (userId, tenantId) => {
      const inRequest = AsyncLocalStorage.snapshot();
      askLater = () => inRequest(() => CheckTenantAccess(userId, tenantId));
      expect(await askLater()).to.deep.equal({ allowed: true });
    });

    suspended = true;
    expect(await askLater()).to.deep.equal({ allowed: false, code: SUSPENDED });
    suspended = false;
    expect(await askLater()).to.deep.equal({ allowed: true });
  });
});

describe("[integration] what a page request answers a refused caller", () => {
  let gateCalls: string[];

  beforeEach(async () => {
    await resetDatabase();
    gateCalls = [];
    const denying = (id: string) => () => {
      gateCalls.push(id);
      return { allowed: false, code: `${SUSPENDED}.${id}` } as const;
    };
    registerGate(denying("last"), "page-access-last", 2);
    registerGate(denying("first"), "page-access-first", 1);
  });

  afterEach(unregisterChecks);

  it("refuses a denied tenant with its first gate's code, before the page permission (fails when a later gate or the permission answers first)", async () => {
    for (const { accessToken } of [
      await memberHolding([PAGE]),
      await memberHolding([]),
      await registerUser({ owner: true }),
    ]) {
      const response = await openPage(authorizedClient(accessToken));
      expect(response.status).to.equal(HTTP_FORBIDDEN);
      expect(response.data).to.equal(`${SUSPENDED}.first`);
    }
    expect(new Set(gateCalls)).to.deep.equal(new Set(["first"]));
  });

  it("answers an unknown page before any gate (fails when a request asks its gates up front)", async () => {
    const { accessToken } = await memberHolding([PAGE]);
    const response = await openPage(authorizedClient(accessToken), "/no-page");
    expect(response.status).to.equal(HTTP_NOT_FOUND);
    expect(response.data).to.equal("error.page_not_found");
    expect(gateCalls).to.deep.equal([]);
  });

  it("serves a visitor a public page and a redacted private one, without a gate (fails when a request asks its gates up front)", async () => {
    const visitor = createClient();
    const publicPage = await openPage(visitor, PUBLIC_PAGE);
    expect(publicPage.status).to.equal(HTTP_OK);
    expect(publicPage.data.route.hasAccess).to.equal(true);

    const privatePage = await openPage(visitor);
    expect(privatePage.status).to.equal(HTTP_OK);
    expect(privatePage.data.route.hasAccess).to.equal(false);
    expect(privatePage.data.route.displayName).to.equal("");
    expect(gateCalls).to.deep.equal([]);
  });

  it("serves a denied member a public page (fails when a denial refuses every page)", async () => {
    const { accessToken } = await memberHolding([]);
    const response = await openPage(authorizedClient(accessToken), PUBLIC_PAGE);
    expect(response.status).to.equal(HTTP_OK);
    expect(response.data.route.hasAccess).to.equal(true);
  });
});
