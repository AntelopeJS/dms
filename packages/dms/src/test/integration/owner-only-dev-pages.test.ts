import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  getRegisteredRouteHandlers,
  getRegisteredRoutes,
  UnregisterRoute,
} from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel } from "@antelopejs/interface-dms/db";
import {
  PageMetadata,
  type PageInfo,
  pageRoutePath,
  internal as pageInterfaceInternal,
} from "@antelopejs/interface-dms/page";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { startMockupEngine, stopMockupEngine } from "../../mockup";
import type { RoleEditorPermissionNode } from "../../pages/permissions";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { createClient } from "../helpers/http";

const EDITOR_TREE = pageRoutePath("/settings/workspace/roles", "/editor-tree");
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;

interface DevPage {
  slug: string;
  /** The `place` option of the layout the page names: the viewer names none. */
  place?: "list" | "new";
}

interface DevArea {
  name: string;
  pages: readonly DevPage[];
  api: string;
  start: (scratch: string) => void;
  stop: () => void;
}

/** The development-only areas whose pages must stay the platform owner's alone. */
const DEV_AREAS: DevArea[] = [
  {
    name: "Studio",
    pages: [
      { slug: "/studio/:name" },
      { slug: "/studio", place: "list" },
      { slug: "/studio/new", place: "new" },
    ],
    api: "/api/mockup",
    start: (scratch) => startMockupEngine(scratch),
    stop: stopMockupEngine,
  },
];

function unregisterRoutesUnder(api: string): void {
  for (const route of getRegisteredRoutes()) {
    if (route.location.startsWith(api)) UnregisterRoute(Number(route.id));
  }
}

function registeredPage(slug: string): PageInfo | undefined {
  for (const { handler } of getRegisteredRouteHandlers()) {
    const { pageInfo } = GetMetadata(handler.controller, PageMetadata);
    if (pageInfo?.fullSlug === slug) return pageInfo;
  }
  return undefined;
}

async function memberHolding(permission: string): Promise<AxiosInstance> {
  const [role] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
    name: `Holds ${permission}`,
    permissions: [permission],
  });
  const member = await registerUser({ roles_ids: [role] });
  return authorizedClient(member.accessToken);
}

function nodeIds(nodes: RoleEditorPermissionNode[]): string[] {
  return nodes.flatMap((node) => [node.id, ...nodeIds(node.children ?? [])]);
}

for (const { name, pages, api, start, stop } of DEV_AREAS) {
  describe(`[integration] the ${name} development pages`, () => {
    let scratch: string;

    before(async () => {
      scratch = await mkdtemp(join(tmpdir(), "dms-owner-only-page-"));
      start(scratch);
    });

    after(async () => {
      stop();
      unregisterRoutesUnder(api);
      for (const { slug } of pages) {
        const registered = registeredPage(slug);
        if (registered) {
          pageInterfaceInternal.RegisterPage.unregister(registered);
        }
      }
      await rm(scratch, { recursive: true, force: true });
    });

    for (const { slug, place } of pages) {
      describePage(slug, place);
    }
  });
}

function describePage(slug: string, place: DevPage["place"]): void {
  describe(`the page at ${slug}`, () => {
    let page: PageInfo;
    let layout: string;

    before(() => {
      const found = registeredPage(slug);
      if (!found) throw new Error(`${slug} registered no page`);
      page = found;
      layout = pageRoutePath(page.fullSlug, "/pagelayout");
    });

    beforeEach(resetDatabase);

    it("refuses a member whose role holds the page's permission", async () => {
      const member = await memberHolding(page.fullId);

      const answer = await member.get(layout);

      expect(answer.status, JSON.stringify(answer.data)).to.equal(
        HTTP_FORBIDDEN,
      );
      expect(answer.data).to.equal("$dms.refusals.auth.owner_only");
    });

    it("refuses a caller with no session", async () => {
      const answer = await createClient().get(layout);

      expect(answer.status).to.not.equal(HTTP_OK);
    });

    it("serves the page to the platform owner", async () => {
      const owner = await registerUser({ owner: true });

      const answer = await authorizedClient(owner.accessToken).get(layout);

      expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
    });

    it("draws the Studio's layout, with the place the page is in (fails when the list or the New mockup page asks for the dashboard's layout, or the viewer names a place)", async () => {
      const owner = await registerUser({ owner: true });

      const answer = await authorizedClient(owner.accessToken).get(layout);

      expect(answer.data.layout).to.deep.include({
        componentName: "dms-mockup-layout",
        options: place === undefined ? {} : { place },
      });
    });

    it("is left out of the Roles editor, so no role can be granted it", async () => {
      const owner = await registerUser({ owner: true });

      const tree = await authorizedClient(owner.accessToken).get<
        RoleEditorPermissionNode[]
      >(EDITOR_TREE);

      expect(tree.status, JSON.stringify(tree.data)).to.equal(HTTP_OK);
      expect(nodeIds(tree.data)).to.not.include(page.fullId);
    });
  });
}
