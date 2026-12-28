import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { type PageLayout, pageRoutePath } from "@antelopejs/interface-dms/page";
import {
  RegisterTenantAccessGate,
  internal as gateInternal,
} from "@antelopejs/interface-dms/tenant-access";
import {
  PAGES_UNDER_PUBLIC_CATEGORY,
  RECORD_PAGE_BLOCK,
  RECORD_PAGE_BLOCK_TITLE,
  RECORD_PAGE_GATED_BUTTON,
  RECORD_PAGE_KINDS,
  type RecordPageKind,
  recordPageId,
  recordReads,
} from "../attachment-host/record-pages";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { findUserByEmail } from "../helpers/fixtures";
import { createClient } from "../helpers/http";
import { sessionAccessToken } from "../helpers/session-token";

const SECOND_TENANT = "page-layout-second";
const RECORD_NAME = "Depot of the harbour";
const SUSPENDED = "page-layout.suspended";
const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;

type Caller = "visitor" | "member" | "granted member";

const OPENED_BY: Record<RecordPageKind, Caller[]> = {
  permission: ["granted member"],
  authOnly: ["member", "granted member"],
  noComponentPermissions: ["granted member"],
  publicAccess: ["visitor", "member", "granted member"],
};

interface PageAnswer {
  route: { hasAccess: boolean };
  layout: PageLayout;
}

const EMPTY_LAYOUT: unknown = JSON.parse(
  JSON.stringify({ layout: DefaultLayout(), components: {} }),
);

async function insertRole(
  tenantId: string,
  name: string,
  permissions: string[] = [],
): Promise<string> {
  const [role] = await GetModel(RoleModel, tenantId).insert({
    name,
    permissions,
  });
  return role;
}

async function memberHolding(permissions: string[]): Promise<AxiosInstance> {
  const role = await insertRole(DEFAULT_TENANT_ID, "Holds", permissions);
  const member = await registerUser({ roles_ids: [role] });
  return authorizedClient(member.accessToken);
}

const openPage = (client: AxiosInstance, page: string, id: string) =>
  client.get<PageAnswer>("/dms/page", {
    params: { path: `/${page}/${id}`, shared: "false" },
  });

const readLayout = (client: AxiosInstance, page: string, id: string) =>
  client.get<PageLayout>("/dms/pagelayout", {
    params: { slug: `/${page}/:id`, id },
  });

describe("[integration] who is answered the layout of a page", () => {
  let recordId: string;
  let callers: Record<Caller, AxiosInstance>;

  before(async () => {
    await resetDatabase();
    recordId = await insertRole(DEFAULT_TENANT_ID, RECORD_NAME);
    const pages = RECORD_PAGE_KINDS.flatMap((kind) => [
      recordPageId(kind, true),
      recordPageId(kind, false),
    ]);
    callers = {
      visitor: createClient(),
      member: await memberHolding([]),
      "granted member": await memberHolding(
        pages.flatMap((page) => [page, `${page}.${RECORD_PAGE_BLOCK}`]),
      ),
    };
  });

  beforeEach(() => {
    recordReads.length = 0;
  });

  for (const kind of RECORD_PAGE_KINDS) {
    for (const reads of [true, false]) {
      const page = recordPageId(kind, reads);
      for (const caller of ["visitor", "member", "granted member"] as const) {
        const opens = OPENED_BY[kind].includes(caller);
        it(`${opens ? "serves" : "refuses"} ${page} to a ${caller} on every route`, async () => {
          const client = callers[caller];
          const opened = await openPage(client, page, recordId);
          const layout = await readLayout(client, page, recordId);
          const own = await client.get<PageLayout>(
            pageRoutePath(`${page}/${recordId}`, "/pagelayout"),
          );

          expect(opened.status, JSON.stringify(opened.data)).to.equal(HTTP_OK);
          expect(layout.status, JSON.stringify(layout.data)).to.equal(HTTP_OK);
          expect(opened.data.route.hasAccess).to.equal(opens);
          expect(own.status === HTTP_OK).to.equal(opens);

          if (!opens) {
            expect(opened.data.layout).to.deep.equal(EMPTY_LAYOUT);
            expect(layout.data).to.deep.equal(EMPTY_LAYOUT);
            expect(recordReads).to.deep.equal([]);
            return;
          }
          for (const answer of [opened.data.layout, layout.data, own.data]) {
            const text = JSON.stringify(answer);
            expect(text).to.include(RECORD_PAGE_BLOCK_TITLE);
            expect(text.includes(encodeURIComponent(RECORD_NAME))).to.equal(
              reads,
            );
            expect(text.includes(RECORD_PAGE_GATED_BUTTON)).to.equal(
              reads && caller === "granted member",
            );
          }
          expect(recordReads).to.deep.equal(reads ? [page, page, page] : []);
        });
      }
    }
  }

  for (const page of Object.keys(PAGES_UNDER_PUBLIC_CATEGORY)) {
    const opens = page === "open-inherits";
    it(`${opens ? "serves" : "refuses"} ${page} to a visitor under a publicAccess category (fails when the category's flag wins over the page's own)`, async () => {
      const own = await callers.visitor.get(
        pageRoutePath(`record-open/${page}`, "/pagelayout"),
      );
      expect(own.status).to.equal(opens ? HTTP_OK : HTTP_UNAUTHORIZED);
    });
  }

  it("answers 404 for a page that is not registered", async () => {
    const answer = await readLayout(callers.member, "no-such-page", recordId);
    expect(answer.status).to.equal(HTTP_NOT_FOUND);
    expect(answer.data).to.equal("error.page_not_found");
  });
});

describe("[integration] the layout of a page and the caller's workspace", () => {
  beforeEach(resetDatabase);

  it("reads the record in the caller's workspace, whatever workspace the request names", async () => {
    const page = recordPageId("authOnly", true);
    const home = await insertRole(DEFAULT_TENANT_ID, RECORD_NAME);
    const member = await registerUser();
    await GetModel(TenantMemberModel, SECOND_TENANT).insert({
      userId: member.userId,
      roleIds: [],
      isTenantOwner: false,
      invitedBy: null,
    });
    const second = authorizedClient(
      await sessionAccessToken(
        SECOND_TENANT,
        await findUserByEmail(member.email),
      ),
    );
    const statusOf = (answer: PageLayout) => answer.layout?.options;

    const own = await readLayout(
      authorizedClient(member.accessToken),
      page,
      home,
    );
    expect(statusOf(own.data)).to.include({ recordStatus: "found" });

    for (const answer of [
      (await openPage(second, page, home)).data.layout,
      (await readLayout(second, page, home)).data,
      (
        await second.get<PageLayout>(
          pageRoutePath(`${page}/${home}`, "/pagelayout"),
        )
      ).data,
      (
        await second.get<PageAnswer>("/dms/page", {
          params: {
            path: `/${page}/${home}`,
            workspace: DEFAULT_TENANT_ID,
            tenantId: DEFAULT_TENANT_ID,
          },
        })
      ).data.layout,
    ]) {
      expect(statusOf(answer)).to.include({ recordStatus: "missing" });
      expect(JSON.stringify(answer)).to.not.include(
        encodeURIComponent(RECORD_NAME),
      );
    }
  });

  it("answers the code of the gate that refuses the workspace, with or without the page's permission", async () => {
    const page = recordPageId("permission", true);
    const id = await insertRole(DEFAULT_TENANT_ID, RECORD_NAME);
    const members = [await memberHolding([page]), await memberHolding([])];
    const gate = {
      id: "page-layout-gate",
      order: 0,
      gate: () => ({ allowed: false, code: SUSPENDED }) as const,
    };
    RegisterTenantAccessGate(gate);
    recordReads.length = 0;
    try {
      for (const member of members) {
        const answer = await readLayout(member, page, id);
        expect(answer.status).to.equal(HTTP_FORBIDDEN);
        expect(answer.data).to.equal(SUSPENDED);
      }
    } finally {
      gateInternal.RegisterTenantAccessGate.unregister(gate);
    }
    expect(recordReads).to.deep.equal([]);
  });
});
