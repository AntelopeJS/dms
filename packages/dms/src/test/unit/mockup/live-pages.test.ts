import { ImplementInterface } from "@antelopejs/interface-core";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import * as pageInterface from "@antelopejs/interface-dms/page";
import {
  PageController,
  RegisterPageExtension,
  workspaceSettingsCategory,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import { expect } from "chai";
import * as pageImpl from "../../../implementations/dms/page";
import * as permissionsImpl from "../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../implementations/dms/permissions-resolver";
import {
  readRegisteredPage,
  readRegisteredSettings,
  type RegisteredMenuNode,
} from "../../../implementations/dms/services";
import {
  compileSpecWithModules,
  mockupNameSchema,
  parseSpec,
  stateParts,
} from "../../../mockup";
import { moduleContext } from "../../helpers/mockup-modules";
import {
  definePage,
  registerPage,
  settle,
} from "../interfaces/dms/page-extension.helpers";

const block = (name: string) => CustomComponent(name).meta({ name });

describe("[unit] a registered page read as the dashboard serves it", () => {
  before(() => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(pageInterface, pageImpl);
  });

  it("lists the page's own blocks and each injected one in the order the page serves them, a dotted anchor among the children of its block, with the page's title, icon, category and API path (fails when the extension's blocks are left out, land at the end, or the page is read from its declaration instead of the served layout)", async () => {
    class Target extends PageController("lp-served", {
      displayName: "$page.lp.served",
      description: "Served.",
      icon: "i-ph-gear",
      category: workspaceSettingsCategory,
    }) {
      static header = block("Header");
      static content = block("Content").child("table", block("Table"));
    }
    await registerPage(Target);
    class Extension {
      static intro = block("Intro").before("header");
      static note = block("Note").before("content.table");
    }
    RegisterPageExtension("settings.workspace.lp-served")(Extension);
    await settle();

    const page = await readRegisteredPage("settings.workspace.lp-served");

    expect(page).to.include({
      id: "settings.workspace.lp-served",
      title: "$page.lp.served",
      description: "Served.",
      icon: "i-ph-gear",
      category: "settings.workspace",
      api: "/dms/pages/settings/workspace/lp-served",
    });
    expect(page?.components.map((component) => component.id)).to.deep.equal([
      "intro",
      "header",
      "content",
    ]);
    expect(
      page?.components[2]?.children?.map((child) => child.id),
    ).to.deep.equal(["note", "table"]);
    expect(page?.components[0]?.componentName).to.be.a("string");
  });

  it("answers nothing for a page no module registers (fails when an unknown id reads as an empty page)", async () => {
    expect(await readRegisteredPage("settings.workspace.lp-nobody")).to.equal(
      undefined,
    );
  });

  it("is plain JSON, as the layout route sends it: nothing a client cannot hold survives (fails when a function or a class instance reaches the state)", async () => {
    class Target extends definePage("lp-json") {
      static header = block("Header");
    }
    await registerPage(Target);

    const page = await readRegisteredPage("pages.lp-json");

    expect(JSON.parse(JSON.stringify(page))).to.deep.equal(page);
  });
});

function pageIds(node: RegisteredMenuNode): string[] {
  return [
    ...(node.layoutUrl === undefined ? [] : [node.fullId]),
    ...node.childrenOrders.flatMap((id) => pageIds(node.children[id])),
  ];
}

describe("[unit] the real settings read from the menu", () => {
  it("lists the menu under the settings root in its order, hidden entries left out, and each page it opens, as served (fails when the menu is rebuilt in another order, a hidden page is listed, or a listed page has no served layout)", async () => {
    class Visible extends PageController("lp-menu-visible", {
      displayName: "Visible",
      category: workspaceSettingsCategory,
      order: 90,
    }) {
      static header = block("Header");
    }
    class Hidden extends PageController("lp-menu-hidden", {
      displayName: "Hidden",
      category: workspaceSettingsCategory,
      hidden: true,
    }) {
      static header = block("Header");
    }
    await registerPage(Visible);
    await registerPage(Hidden);

    const settings = await readRegisteredSettings();

    if (!settings) throw new Error("the settings root is not registered");
    const workspace = settings.menu.children.workspace;
    expect(workspace?.layoutUrl).to.equal(undefined);
    expect(workspace?.childrenOrders).to.include("lp-menu-visible");
    expect(workspace?.childrenOrders).to.not.include("lp-menu-hidden");
    const ids = pageIds(settings.menu);
    expect(ids).to.include("settings.workspace.lp-menu-visible");
    expect(ids).to.not.include("settings.workspace.lp-menu-hidden");
    const served = settings.pages.find(
      (page) => page.id === "settings.workspace.lp-menu-visible",
    );
    expect(served?.components.map((component) => component.id)).to.deep.equal([
      "header",
    ]);
  });
});

describe("[unit] the real settings in a mockup's state", () => {
  const settings = {
    menu: {
      id: "settings",
      fullId: "settings",
      fullSlug: "/settings",
      displayName: "$page.settings.title",
      children: {},
      childrenOrders: [],
    },
    pages: [],
  };

  function compile(context: ReturnType<typeof moduleContext>) {
    const read = parseSpec(
      JSON.stringify({
        version: 1,
        pages: [{ id: "home", title: "Home", tree: [] }],
      }),
    );
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    return compileSpecWithModules(
      mockupNameSchema.parse("demo"),
      read.spec,
      undefined,
      async () => context,
    );
  }

  it("are carried from what the project registers into the state a viewer receives, and absent while no settings root is registered (fails when the viewer never learns the settings, or the state claims some a project lacks)", async () => {
    const carried = await compile(moduleContext({ settings }));
    const bare = await compile(moduleContext());

    expect(carried.settings).to.deep.equal(settings);
    expect(stateParts(carried).settings).to.deep.equal(settings);
    expect(bare).to.not.have.property("settings");
    expect(stateParts(bare)).to.not.have.property("settings");
  });
});
