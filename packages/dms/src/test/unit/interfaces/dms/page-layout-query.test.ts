import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { ComponentBuilder } from "@antelopejs/interface-dms/component";
import { expect } from "chai";
import { z } from "zod";
import {
  buildPagePayload,
  pageParamsOf,
  internal as pageImplInternal,
} from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import * as tenantAccessImpl from "../../../../implementations/dms/tenant-access";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import {
  GetPageLayoutBySlug,
  PageController,
  PageMetadata,
  internal as pageInterfaceInternal,
  pagesCategory,
} from "@antelopejs/interface-dms/page";
import { readRequestQuery } from "@antelopejs/interface-dms/page/internal/metadata-helpers";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import {
  registerTestPage,
  stubPageAccessModels,
} from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";
import { requestContextFixture } from "../../../helpers/request-context";

const TENANT = "layout-query-tenant";
const OWNER = userFixture({ _id: "layout-query-owner", owner: true });
const models = stubPageAccessModels([]);
const requestAt = (url: URL) => requestContextFixture(url);

const ServedOptionsOf = z.object({
  componentName: z.string(),
  options: z.record(z.string(), z.unknown()).optional(),
});

const ServedComponent = ServedOptionsOf.extend({
  children: z
    .array(z.object({ id: z.string(), component: ServedOptionsOf }))
    .optional(),
});

const HeaderAction = z
  .object({
    id: z.string(),
    target: z
      .object({
        url: z.string().optional(),
        component: ServedComponent.optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const ServedStatus = z
  .object({
    headerActionsQuery: z.record(z.string(), z.string()).optional(),
    headerActionsParams: z.record(z.string(), z.string()).optional(),
    recordStatus: z.string().optional(),
  })
  .passthrough();

const ServedOptionsSchema = ServedStatus.extend({
  headerActions: z.array(HeaderAction),
});

type ServedOptions = z.infer<typeof ServedOptionsSchema>;

const headerOptions = (layout: { options?: unknown } | undefined) =>
  ServedOptionsSchema.parse(layout?.options);

const statusOptions = (layout: { options?: unknown } | undefined) =>
  ServedStatus.parse(layout?.options);

describe('[unit] interfaces/dms/page — header availability reads the page query: a language page enables "Download" only for a language the workspace in `?workspace=` has, and the layout says which query it was served for', () => {
  const cleanups: Array<() => void> = [];
  let slug = "";

  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(tenantAccessInterface, tenantAccessImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);

    const controller: ControllerClass = PageController(
      "lq-language",
      { displayName: "Language", category: pagesCategory },
      DefaultLayout({
        headerActions: [
          {
            id: "download",
            label: "Download",
            target: { type: "page", url: "/download?locale={{query.locale}}" },
            availability: ({ query }) =>
              query?.workspace === "web"
                ? undefined
                : { reason: "$lang.unknown_workspace" },
          },
          {
            id: "add-language",
            label: "Add language",
            target: { type: "page", url: "/languages/new" },
            availability: ({ query }) =>
              query?.workspace === "locked" ? { hidden: true } : undefined,
          },
        ],
      }),
    );
    cleanups.push(await registerTestPage(controller));
    slug = GetMetadata(controller, PageMetadata).pageInfo?.fullSlug ?? "";
  });

  after(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  async function serve(query?: Record<string, string>) {
    const handler = GetPageLayoutBySlug(slug);
    if (!handler) throw new Error(`no layout handler for ${slug}`);
    const layout = await handler({
      user: OWNER,
      memberModel: models.memberModel,
      roleModel: models.roleModel,
      tenantId: TENANT,
      query,
    });
    return headerOptions(layout.layout);
  }

  it("enables the button for the query its availability accepts", async () => {
    const options = await serve({ workspace: "web" });
    expect(options.headerActions[0]).to.not.have.property("disabled");
    expect(options.headerActionsQuery).to.deep.equal({ workspace: "web" });
    expect(options).to.not.have.property("recordStatus");
  });

  it("disables it for another query, and without one", async () => {
    expect(
      (await serve({ workspace: "gone" })).headerActions[0],
    ).to.deep.include({
      disabled: true,
      disabledReason: "$lang.unknown_workspace",
    });
    const bare = await serve();
    expect(bare.headerActions[0]).to.deep.include({ disabled: true });
    expect(bare.headerActionsQuery).to.deep.equal({});
  });

  it("leaves out the button its availability hides for the query", async () => {
    const ids = (options: ServedOptions) =>
      options.headerActions.map((action) => action.id);
    const locked = await serve({ workspace: "locked" });
    expect(ids(locked)).to.deep.equal(["download"]);
    expect(locked.headerActionsQuery).to.deep.equal({ workspace: "locked" });
    expect(ids(await serve({ workspace: "web" }))).to.deep.equal([
      "download",
      "add-language",
    ]);
  });

  it("resolves the page request's buttons with the page query it carries", async () => {
    const pageRequest = (query: string) =>
      requestAt(
        new URL(
          `http://dms.test/dms/page?path=${encodeURIComponent(slug)}&shared=false${query}`,
        ),
      );
    const served = async (query: string) =>
      headerOptions(
        (
          await buildPagePayload(
            slug,
            OWNER,
            models.memberModel,
            models.roleModel,
            TENANT,
            false,
            pageRequest(query),
          )
        ).layout.layout,
      );

    const withQuery = await served("&workspace=web");
    expect(withQuery.headerActions[0]).to.not.have.property("disabled");
    expect(withQuery.headerActionsQuery).to.deep.equal({ workspace: "web" });
    const bare = await served("");
    expect(bare.headerActions[0]).to.deep.include({ disabled: true });
    expect(bare.headerActionsQuery).to.deep.equal({});
  });

  it("reads one value per name from the layout request", () => {
    expect(
      readRequestQuery({
        url: new URL("http://dms.test/p/pagelayout?workspace=web&tag=a&tag=b"),
      }),
    ).to.deep.equal({ workspace: "web", tag: "b" });
  });
});

describe("[unit] interfaces/dms/page — header availability reads the route parameters, as a detail page reads its record from them and not the query: its header buttons hide themselves when `/:id` names no record", () => {
  const cleanups: Array<() => void> = [];
  let pattern = "";

  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(tenantAccessInterface, tenantAccessImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);

    const controller: ControllerClass = PageController(
      "lq-project",
      {
        displayName: "Project",
        category: pagesCategory,
        urlSlug: "lq-projects/:id",
        hidden: true,
      },
      DefaultLayout({
        headerActions: [
          {
            id: "edit",
            label: "Edit",
            target: { type: "page", url: "/edit" },
            availability: ({ params }) =>
              params?.id === "p1" ? undefined : { hidden: true },
          },
        ],
      }),
    );
    cleanups.push(await registerTestPage(controller));
    pattern = GetMetadata(controller, PageMetadata).pageInfo?.fullSlug ?? "";
  });

  after(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  async function served(id: string) {
    const path = pattern.replace(":id", id);
    const payload = await buildPagePayload(
      path,
      OWNER,
      models.memberModel,
      models.roleModel,
      TENANT,
      false,
      requestAt(new URL(`http://dms.test/dms/page?path=${path}&shared=false`)),
    );
    return headerOptions(payload.layout.layout);
  }

  it("serves the button for an existing record, and says which one", async () => {
    const options = await served("p1");
    expect(options.headerActions.map((action) => action.id)).to.deep.equal([
      "edit",
    ]);
    expect(options.headerActionsParams).to.deep.equal({ id: "p1" });
  });

  it("leaves it out for a record that does not exist", async () => {
    const options = await served("missing");
    expect(options.headerActions).to.deep.equal([]);
    expect(options.headerActionsParams).to.deep.equal({ id: "missing" });
  });

  it("reads a path's parameters against the page's pattern, decoded once the path is split, a malformed one as written", () => {
    expect(pageParamsOf("/a/:id/b", "/a/1%2F2/b")).to.deep.equal({ id: "1/2" });
    expect(pageParamsOf("/a/:id/b", "/a/p1/c")).to.deep.equal({});
    expect(pageParamsOf("/a/:id", "/a/100%")).to.deep.equal({ id: "100%" });
  });
});

const cleanups: Array<() => void> = [];
type SiteRecord = {
  _id?: string;
  address: string;
  owner?: { id: string };
  locked?: boolean;
};
const SITES = new Map<string, SiteRecord>([
  [
    "s1",
    { _id: "s1", address: "1 rue de l'Église, Liège", owner: { id: "u&1" } },
  ],
  ["locked", { address: "Gare", locked: true }],
  ["a@b.c", { address: "Poste" }],
]);
let pattern = "";
let notePattern = "";
let formPattern = "";

async function servedLayout(id: string, slug = pattern) {
  const path = slug.replace(":id", id);
  const payload = await buildPagePayload(
    path,
    OWNER,
    models.memberModel,
    models.roleModel,
    TENANT,
    false,
    requestAt(new URL(`http://dms.test/dms/page?path=${path}&shared=false`)),
  );
  return payload.layout.layout;
}

async function served(id: string) {
  return headerOptions(await servedLayout(id));
}

const byId = (options: ServedOptions, id: string) =>
  options.headerActions.find((action) => action.id === id);

function registerRecordCases(): void {
  it("fills the buttons acting on the record with its fields, encoded", async () => {
    const options = await served("s1");
    expect(options.headerActions.map((action) => action.id)).to.deep.equal([
      "directions",
      "edit",
      "delete",
      "help",
    ]);
    expect(byId(options, "directions")?.target?.url).to.equal(
      `https://maps.example.com/?q=${encodeURIComponent("1 rue de l'Église, Liège")}&o=u%261&x={{record.none}}`,
    );
    expect(byId(options, "edit")).to.not.have.property("requiresRecord");
    expect(options).to.not.have.property("record");
    expect(options.headerActionsParams).to.deep.equal({ id: "s1" });
  });

  it("finds the record of an id its address holds percent-encoded, as the link of a menu entry writes it (fails when the loader gets `a%40b.c`)", async () => {
    const options = await served(encodeURIComponent("a@b.c"));
    expect(options.recordStatus).to.equal("found");
    expect(options.headerActionsParams).to.deep.equal({ id: "a@b.c" });
  });

  it("fills the options of the component a modal opens, encoded in a URL and raw elsewhere", async () => {
    const options = headerOptions(await servedLayout("s1", formPattern));
    expect(options.headerActions.map((action) => action.id)).to.deep.equal([
      "rename",
      "notes",
      "help",
    ]);
    expect(byId(options, "rename")?.target?.component).to.deep.equal({
      componentName: "lq-form-block",
      options: {
        fetchUrl: "/api/sites/s1?by=u%261",
        submitDefaults: { owner: "u&1" },
        title: "Rename 1 rue de l'Église, Liège",
      },
      children: [
        {
          id: "hint",
          component: {
            componentName: "lq-hint",
            options: {
              items: [
                "1 rue de l'Église, Liège",
                { to: "/x/1%20rue%20de%20l'%C3%89glise%2C%20Li%C3%A8ge" },
              ],
            },
          },
        },
      ],
    });
  });

  it("fills a child of the component when only the child names the record", async () => {
    const options = headerOptions(await servedLayout("s1", formPattern));
    expect(
      byId(options, "notes")?.target?.component?.children?.[0]?.component
        .options,
    ).to.deep.equal({ fetchUrl: "/api/notes?site=s1" });
  });

  it("leaves a modal button naming the record out when there is none", async () => {
    for (const id of ["missing", "broken"]) {
      const options = headerOptions(await servedLayout(id, formPattern));
      expect(options.headerActions.map((action) => action.id)).to.deep.equal([
        "help",
      ]);
    }
  });

  it("hands the record to every availability of the page", async () => {
    const options = await served("locked");
    expect(byId(options, "delete")).to.include({
      disabled: true,
      disabledReason: "$sites.locked",
    });
    expect(byId(await served("s1"), "delete")).to.not.have.property("disabled");
  });

  it("leaves the buttons acting on the record out when there is none", async () => {
    for (const id of ["missing", "broken"]) {
      const options = await served(id);
      expect(options.headerActions.map((action) => action.id)).to.deep.equal([
        "delete",
        "help",
      ]);
      expect(options.headerActionsParams).to.deep.equal({ id });
    }
  });

  it("says whether it found the record, found none, or failed to read it", async () => {
    expect((await served("s1")).recordStatus).to.equal("found");
    expect((await served("missing")).recordStatus).to.equal("missing");
    expect((await served("broken")).recordStatus).to.equal("error");
  });

  it("says it on a page without header buttons too, with the URL it read", async () => {
    const options = statusOptions(await servedLayout("gone", notePattern));
    expect(options).to.include({ recordStatus: "missing" });
    expect(options.headerActionsParams).to.deep.equal({ id: "gone" });
    expect(options).to.not.have.property("headerActions");
  });
}

describe("[unit] interfaces/dms/page — the page's record, read with its layout (`DefaultLayout({ record })`): the header buttons acting on it take its fields as `{{record.X}}`, or are left out without it, and every availability of the page reads it", () => {
  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(tenantAccessInterface, tenantAccessImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);

    const controller: ControllerClass = PageController(
      "lq-site",
      {
        displayName: "Site",
        category: pagesCategory,
        urlSlug: "lq-sites/:id",
        hidden: true,
      },
      DefaultLayout({
        record: ({ params }) => {
          if (params?.id === "broken") throw new Error("database down");
          return SITES.get(params?.id ?? "");
        },
        headerActions: [
          {
            id: "directions",
            label: "Directions",
            target: {
              type: "external",
              url: "https://maps.example.com/?q={{record.address}}&o={{record.owner.id}}&x={{record.none}}",
            },
          },
          {
            id: "edit",
            label: "Edit",
            requiresRecord: true,
            target: { type: "page", url: "/lq-sites/{{params.id}}/edit" },
          },
          {
            id: "delete",
            label: "Delete",
            target: { type: "page", url: "/delete" },
            availability: ({ record }) =>
              record?.locked ? { reason: "$sites.locked" } : undefined,
          },
          { id: "help", label: "Help", target: { type: "page", url: "/help" } },
        ],
      }),
    );
    cleanups.push(await registerTestPage(controller));
    pattern = GetMetadata(controller, PageMetadata).pageInfo?.fullSlug ?? "";

    const form: ControllerClass = PageController(
      "lq-form",
      {
        displayName: "Form",
        category: pagesCategory,
        urlSlug: "lq-forms/:id",
        hidden: true,
      },
      DefaultLayout({
        record: ({ params }) => SITES.get(params?.id ?? ""),
        headerActions: [
          {
            id: "rename",
            label: "Rename",
            target: {
              type: "modal",
              component: new ComponentBuilder("lq-form-block")
                .options({
                  fetchUrl: "/api/sites/{{record._id}}?by={{record.owner.id}}",
                  submitDefaults: { owner: "{{record.owner.id}}" },
                  title: "Rename {{record.address}}",
                })
                .child(
                  "hint",
                  new ComponentBuilder("lq-hint").options({
                    items: [
                      "{{record.address}}",
                      { to: "/x/{{record.address}}" },
                    ],
                  }),
                ),
            },
          },
          {
            id: "notes",
            label: "Notes",
            target: {
              type: "drawer",
              component: new ComponentBuilder("lq-panel").child(
                "list",
                new ComponentBuilder("lq-list").options({
                  fetchUrl: "/api/notes?site={{record._id}}",
                }),
              ),
            },
          },
          { id: "help", label: "Help", target: { type: "page", url: "/help" } },
        ],
      }),
    );
    cleanups.push(await registerTestPage(form));
    formPattern = GetMetadata(form, PageMetadata).pageInfo?.fullSlug ?? "";

    const note: ControllerClass = PageController(
      "lq-note",
      {
        displayName: "Note",
        category: pagesCategory,
        urlSlug: "lq-notes/:id",
        hidden: true,
      },
      DefaultLayout({ record: ({ params }) => SITES.get(params?.id ?? "") }),
    );
    cleanups.push(await registerTestPage(note));
    notePattern = GetMetadata(note, PageMetadata).pageInfo?.fullSlug ?? "";
  });

  after(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  registerRecordCases();
});
