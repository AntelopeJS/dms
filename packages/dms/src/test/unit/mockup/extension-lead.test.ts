import { expect } from "chai";
import type { JsonObject } from "../../../mockup";
import {
  compiled,
  extension,
  MEMBERS,
  section,
  specOf,
} from "../../helpers/mockup-extensions";

describe("[unit] mockup page extensions: what the lead gives the page", () => {
  it("keeps the lead's route and header buttons, and none of a page merged into it (fails when the extended page drops them, so its row is never read)", () => {
    const button = (label: string): JsonObject => ({
      label,
      target: { type: "page", url: "page:home" },
    });
    const result = compiled(
      specOf([
        {
          id: "home",
          title: "Home",
          fixtures: { orders: [{ _id: "o1", customer: "Acme" }] },
          tree: [],
        },
        extension(
          "lead",
          MEMBERS,
          {
            parent: "home",
            route: ":id",
            headerActions: [button("Export")],
          },
          [
            {
              type: "ResourceForm",
              options: {
                fetchUrl: "fixture:orders",
                mode: "view",
                fields: [{ id: "customer", label: "Customer", type: "string" }],
              },
            },
          ],
        ),
        extension("merged", MEMBERS, { headerActions: [button("Import")] }),
      ]),
    );

    expect(result.issues).to.deep.equal([]);
    const lead = result.pages.find((page) => page.id === "lead");
    expect(lead?.route).to.deep.equal({ param: "id", sample: "o1" });
    expect(lead?.headerActions).to.deep.equal([
      {
        label: "Export",
        target: { type: "page", url: "/studio/demo?page=home" },
      },
    ]);
  });

  it("keeps the generated form pages of an extension's table under the lead and its place, and sends them back to it (fails when a form page opened from an extension leaves the extended page's menu, or goes back to a page the viewer does not draw)", () => {
    const table: JsonObject = {
      type: "TableView",
      options: {
        caption: "Members",
        fetchUrl: "fixture:rows",
        rowIdKey: "_id",
        columns: { name: { name: "Name", type: "string" } },
        rowActions: { add: true, details: true },
        formContainer: { type: "page" },
      },
    };
    const result = compiled(
      specOf([
        extension("lead", MEMBERS, {}, [section("x")]),
        extension("with-table", MEMBERS, { fixtures: { rows: [] } }, [table]),
      ]),
    );

    const generated = result.pages.filter((entry) => entry.generated);
    expect(generated).to.have.length(2);
    for (const state of generated) {
      expect(JSON.stringify(state.tree)).to.contain("/studio/demo?page=lead");
      expect(JSON.stringify(state.tree)).not.to.contain("page=with-table");
      expect(state.parent).to.equal("lead");
      expect(state.place).to.deep.equal({
        kind: "extension",
        target: MEMBERS,
        menu: "settings",
      });
    }
  });
});

describe("[unit] mockup page extensions: where a sub-page of one lives", () => {
  const detailOf = (target: string, modules: string[] = []) => {
    const { pages } = compiled(
      specOf(
        [
          extension("lead", target),
          { id: "detail", title: "Detail", parent: "lead", tree: [] },
          { id: "deep", title: "Deep", parent: "detail", tree: [] },
        ],
        modules,
      ),
    );
    return ["detail", "deep"].map((id) => {
      const found = pages.find((page) => page.id === id);
      return { place: found?.place, layout: found?.layout };
    });
  };

  it("puts the sub-pages of an extended settings page in its section, in the settings layout (fails when they fall to the app's menu, or the category `user` is not read as the account section)", () => {
    const layout = { type: "settings" };
    for (const [target, place] of [
      [MEMBERS, { kind: "settings", section: "workspace" }],
      ["settings.user.profile", { kind: "settings", section: "account" }],
      ["settings.notifications", { kind: "settings" }],
      ["settings.workspace", { kind: "settings" }],
    ] as const) {
      expect(detailOf(target), target).to.deep.equal([
        { place, layout },
        { place, layout },
      ]);
    }
  });

  it("puts the sub-pages of an extended module page in that module, and those of an app page in the app's menu (fails when only a page's own `module` is followed, or every extension leaves the app)", () => {
    const inSaas = {
      place: { kind: "module", module: "saas" },
      layout: undefined,
    };
    const inApp = { place: { kind: "app" }, layout: undefined };

    expect(detailOf("saas.billing", ["saas"])).to.deep.equal([inSaas, inSaas]);
    expect(detailOf("orders.list", ["saas"])).to.deep.equal([inApp, inApp]);
  });
});
