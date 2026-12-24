import { ImplementInterface } from "@antelopejs/interface-core";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { DefaultLayout } from "@antelopejs/interface-dms/component-options/page-layout";
import * as pageInterface from "@antelopejs/interface-dms/page";
import {
  internal as pageInterfaceInternal,
  PageController,
  pagesCategory,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import {
  internal as quickActionsInterface,
  QuickAction,
  QuickActionCategory,
} from "@antelopejs/interface-dms/quick-actions";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import * as pageImpl from "../../../implementations/dms/page";
import { internal as pageImplInternal } from "../../../implementations/dms/page";
import * as permissionsImpl from "../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../implementations/dms/permissions-resolver";
import { internal as quickActionsImpl } from "../../../implementations/dms/quick-actions";
import { stubPages, structureOf } from "../../helpers/live-page";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";
import { registerPage } from "../interfaces/dms/page-extension.helpers";

const kpi = (name: string, title: string) => ({
  name,
  type: "KpiCard",
  config: { title, staticValue: 1 },
});
const node = (id: string, title: string) => ({
  type: "KpiCard",
  id,
  options: { title, staticValue: 1 },
});

const copyOf = (id: string, ref: string, tree: object[] = []) => ({
  id,
  title: id,
  livePage: { ref, version: "v1" },
  tree,
});

/** The app's quotes hold `total`, and `won` and `lost` in `row`: the mockup renames `won`, drops `lost` and adds `late`. */
const SPEC = JSON.stringify({
  version: 1,
  pages: [
    copyOf("quotes", "/bp-quotes", [
      node("total", "Total"),
      {
        type: "Card",
        id: "row",
        options: { title: "This year" },
        children: [node("won", "Won this year")],
      },
      node("late", "Late"),
    ]),
    copyOf("quote", "/bp-quotes/:id"),
    copyOf("gone", "/bp-gone"),
    { id: "ideas", title: "Ideas", tree: [] },
  ],
});

const stateSchema = z.object({
  pages: z.array(
    z.object({
      id: z.string(),
      built: z
        .object({
          localBlocks: z.array(
            z.object({
              change: z.string(),
              pointer: z.string(),
              key: z.string().optional(),
            }),
          ),
          removedBlocks: z.array(z.object({ key: z.string() })).optional(),
        })
        .optional(),
    }),
  ),
});

interface Served {
  id: string;
  componentName: string;
  children?: Served[];
}
const servedSchema: z.ZodType<Served> = z.lazy(() =>
  z.object({
    id: z.string(),
    componentName: z.string(),
    children: z.array(servedSchema).optional(),
  }),
);
const answerSchema = z.object({
  kind: z.string(),
  reason: z.string().optional(),
  page: z
    .object({
      title: z.string(),
      frame: z.record(z.string(), z.boolean()),
      headerActions: z.array(
        z.object({ label: z.string(), icon: z.string().optional() }),
      ),
      components: z.array(servedSchema),
    })
    .optional(),
});

const keysOf = (blocks: readonly Served[], parent = ""): string[] =>
  blocks.flatMap(({ id, children = [] }) => [
    `${parent}${id}`,
    ...keysOf(children, `${parent}${id}/`),
  ]);

describe("[unit] mockup routes: the app's page the build page draws beside the mockup's", () => {
  const served = serveMockupRoutes(
    SPEC,
    undefined,
    stubPages([
      structureOf(
        "/bp-quotes",
        [
          kpi("total", "Total"),
          {
            name: "row",
            type: "Card",
            config: { title: "This year" },
            children: [kpi("won", "Won"), kpi("lost", "Lost")],
          },
        ],
        "v1",
      ),
      structureOf("/bp-quotes/:id", [], "v1"),
      structureOf("/bp-gone", [], "v1"),
    ]),
    undefined,
    true,
  );
  let owner: AxiosInstance;
  let unregister: () => void;
  const read = async (page: string) =>
    answerSchema.parse((await owner.get(`${BASE}/desk/built/${page}`)).data);

  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(pageInterface, pageImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);
    ImplementInterface(quickActionsInterface, quickActionsImpl);
    ({ owner } = served());
    const card = (name: string) => CustomComponent(name).meta({ name });
    class Quotes extends PageController("bp-quotes", {
      displayName: "Our quotes",
      category: pagesCategory,
      layout: DefaultLayout({
        hideHeader: true,
        headerActions: [
          { label: "New quote", target: { type: "page", url: "/new" } },
          { label: "", target: { type: "quickAction", id: "bp:call" } },
          { label: "", target: { type: "quickAction", id: "bp:unknown" } },
        ],
      }),
    }) {
      static total = card("Total");
      static row = card("Row")
        .child("won", card("Won"))
        .child("lost", card("Lost"));
    }
    class Quote extends PageController("bp-quote", {
      displayName: "Quote",
      category: pagesCategory,
      urlSlug: "bp-quotes/:id",
    }) {}
    await registerPage(Quotes);
    await registerPage(Quote);
    const category = QuickActionCategory("bp", { displayName: "Quotes" });
    const call = QuickAction("call", {
      category,
      displayName: "Call the customer",
      icon: "i-ph-phone",
      target: { type: "navigate", page: Quotes },
    });
    unregister = () => {
      quickActionsInterface.RegisterQuickAction.unregister(call);
      quickActionsInterface.RegisterQuickActionCategory.unregister(category);
    };
  });

  after(() => unregister());

  it("answers the registered page, custom components and header included, a button that runs a quick action under that action's label, whose blocks go by the keys the relation names the changed and removed ones by (fails when the page is drawn from the mockup's copy, or an outline finds no block)", async () => {
    const { pages } = stateSchema.parse((await owner.get(`${BASE}/desk`)).data);
    const { page } = await read("quotes");

    expect(page?.title).to.equal("Our quotes");
    expect(page?.frame).to.deep.include({ hideHeader: true });
    expect(page?.headerActions).to.deep.equal([
      { label: "New quote" },
      { label: "Call the customer", icon: "i-ph-phone" },
    ]);
    expect(page?.components[0]?.componentName).to.contain("Total");
    expect(keysOf(page?.components ?? [])).to.deep.equal([
      "total",
      "row",
      "row/won",
      "row/lost",
    ]);
    const built = pages.find(({ id }) => id === "quotes")?.built;
    expect(built?.removedBlocks).to.deep.equal([{ key: "row/lost" }]);
    expect(built?.localBlocks).to.deep.equal([
      {
        change: "changed",
        pointer: "/pages/0/tree/1/children/0",
        key: "row/won",
      },
      { change: "added", pointer: "/pages/0/tree/2" },
    ]);
  });

  it("says why it has no page to draw: one that shows a record, one no module serves, one the app does not have yet (fails when the build page waits for an image that never comes)", async () => {
    expect(await read("quote")).to.deep.equal({
      kind: "none",
      reason: "needs_record",
    });
    expect(await read("gone")).to.deep.equal({
      kind: "none",
      reason: "not_served",
    });
    expect(await read("ideas")).to.deep.equal({
      kind: "none",
      reason: "not_served",
    });
  });
});
