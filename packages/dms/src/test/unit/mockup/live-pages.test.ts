import { ImplementInterface } from "@antelopejs/interface-core";
import type { Class } from "@antelopejs/interface-core/decorators";
import { RunWithModuleContext } from "@antelopejs/interface-core/modules";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import {
  Component,
  ComponentBuilder,
  type ComponentInfo,
} from "@antelopejs/interface-dms/component";
import * as pageInterface from "@antelopejs/interface-dms/page";
import {
  PageController,
  RegisterPage,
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
} from "../../../implementations/dms/services";
import { compareDrawn, type RenderedBlock } from "../../../mcp/page-verify";
import {
  compileSpecWithModules,
  loadForViewer,
  mockupNameSchema,
  parseSpec,
  shippedExtensions,
  stateParts,
} from "../../../mockup";
import {
  moduleContext,
  runningModule,
  SAAS_MODULE_ID,
  TEST_CATALOG,
} from "../../helpers/mockup-modules";
import type { RegisteredMenuNode } from "../../../types";
import {
  definePage,
  definePermissionedPage,
  failingComponent,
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

  it("draws the options the page's onFilter hooks set, run as the owner with no user so no hook reads a row (fails when the mockup draws the registered options, or runs the hooks with a user or without every permission)", async () => {
    const seen: { permissions: string[]; user: unknown }[] = [];
    const footer = new ComponentBuilder<{ currency: string }>("lp-footer")
      .options({ currency: "USD" })
      .onFilter((permissions, options, _permissionId, context) => {
        seen.push({ permissions: [...permissions], user: context.user });
        return { ...options, currency: "EUR" };
      });
    class Target extends definePermissionedPage("lp-filtered") {
      static footer = footer;
    }
    await registerPage(Target);

    const page = await readRegisteredPage("pages.lp-filtered");

    expect(page?.components[0]?.options).to.deep.equal({ currency: "EUR" });
    expect(seen).to.deep.equal([{ permissions: ["*"], user: undefined }]);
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

interface HeldComponent {
  component: Component;
  release: () => void;
}

function heldComponent(name: string): HeldComponent {
  let release: () => void = () => undefined;
  const info = new Promise<ComponentInfo>((resolve) => {
    release = () => resolve({ componentName: name });
  });
  return { component: new Component(info, { name }), release };
}

const PROJECT_MODULE = "project-app";

function registerExtensionAs(
  owner: string,
  target: string,
  extension: Class,
): void {
  RunWithModuleContext({ module: owner }, () => {
    RegisterPageExtension(target)(extension);
  });
}

describe("[unit] a registered page read while it registers", () => {
  it("waits for a page still preparing its blocks and for the extensions registered against it, and reads the settled layout (fails when the read answers the empty layout a page publishes before its first block is prepared, or the extension registered a moment ago)", async () => {
    const held = heldComponent("Slow");
    class Target extends definePage("lp-racing") {
      static fast = block("Fast");
      static slow = held.component;
    }
    RegisterPage()(Target);
    await settle();
    class Late {
      static note = block("Note").after("fast");
    }
    RegisterPageExtension("pages.lp-racing")(Late);

    const reading = readRegisteredPage("pages.lp-racing");
    held.release();
    const page = await reading;

    expect(page?.components.map((component) => component.id)).to.deep.equal([
      "fast",
      "note",
      "slow",
    ]);
  });

  it("reads a page that failed to prepare its blocks as not registered (fails when it reads as a page with no blocks, which draws every anchor as unknown)", async () => {
    class Broken extends definePage("lp-broken") {
      static bad = failingComponent();
    }
    await registerPage(Broken);

    expect(await readRegisteredPage("pages.lp-broken")).to.equal(undefined);
  });
});

describe("[unit] a registered page read for the spec that extends it", () => {
  const keepShipped = shippedExtensions(TEST_CATALOG, [
    runningModule("@antelopejs/dms-saas", SAAS_MODULE_ID),
  ]);

  async function registerBuiltTarget(id: string): Promise<string> {
    class Target extends definePage(id) {
      static header = block("Header");
      static content = block("Content");
    }
    await registerPage(Target);
    class Built {
      static kpi = block("Kpi").before("header");
    }
    class Shipped {
      static banner = block("Banner").after("header");
    }
    registerExtensionAs(PROJECT_MODULE, `pages.${id}`, Built);
    registerExtensionAs(SAAS_MODULE_ID, `pages.${id}`, Shipped);
    await settle();
    return `pages.${id}`;
  }

  it("leaves out the extensions the project's own modules register and keeps those of the DMS and the catalog modules, marking each injected block (fails when a built extension stays in the read, a catalog module's is dropped, or an injected block reads as declared)", async () => {
    const id = await registerBuiltTarget("lp-built");

    const everything = await readRegisteredPage(id);
    const read = await readRegisteredPage(id, keepShipped);

    expect(
      everything?.components.map((component) => component.id),
    ).to.deep.equal(["kpi", "header", "banner", "content"]);
    expect(
      read?.components.map((component) => [
        component.id,
        component.injected === true,
      ]),
    ).to.deep.equal([
      ["header", false],
      ["banner", true],
      ["content", false],
    ]);
  });

  it("keeps the extensions of the DMS and of a module that runs a catalog package, and drops those of the project's own module, of a module the catalog does not know and of none (fails when the DMS's own extension, or a working copy of a catalog module, is dropped, or an unowned extension is kept)", () => {
    const keep = shippedExtensions(TEST_CATALOG, [
      runningModule("@antelopejs/dms", "dms-runtime"),
      runningModule("@antelopejs/dms-media", "media-working-copy"),
      runningModule("my-app", PROJECT_MODULE),
      runningModule("@acme/dms-extra", "acme-extra"),
    ]);

    expect(keep("dms-runtime")).to.equal(true);
    expect(keep("media-working-copy")).to.equal(true);
    expect(keep(PROJECT_MODULE)).to.equal(false);
    expect(keep("acme-extra")).to.equal(false);
    expect(keep("not-running")).to.equal(false);
    expect(keep(undefined)).to.equal(false);
  });

  it("draws the spec's blocks once and page_verify pairs every drawn block with the built page's, where reading the built extension too draws the block twice and leaves one missing (fails when the build's own extension is read back into the target)", async () => {
    const id = await registerBuiltTarget("lp-doubled");
    const served = (await readRegisteredPage(id))?.components ?? [];
    const built: RenderedBlock[] = served.map((component) => ({
      path: component.id,
      component: component.componentName,
      present: true,
      visible: true,
    }));
    const compiled = async (keep?: typeof keepShipped) => {
      const target = await readRegisteredPage(id, keep);
      if (!target) throw new Error("the target is not registered");
      const read = parseSpec(
        JSON.stringify({
          version: 1,
          pages: [
            {
              id: "kpi-page",
              title: "Kpi",
              extends: id,
              before: "header",
              tree: [{ type: "Section", options: { title: "Kpi" } }],
            },
          ],
        }),
      );
      if (!read.ok) throw new Error(JSON.stringify(read.issues));
      const { compileSpec } = await import("../../../mockup");
      const state = compileSpec(
        mockupNameSchema.parse("demo"),
        read.spec,
        undefined,
        new Map([[id, target]]),
      ).pages[0];
      return (state?.tree ?? []).map((node, index) => ({
        path: `block-${index}`,
        componentName: node.live ? node.componentName : "Kpi",
        rect: null,
      }));
    };
    const target = { name: "demo", page: "kpi-page" };

    const once = compareDrawn(await compiled(keepShipped), target, built);
    const twice = compareDrawn(await compiled(), target, built);

    expect(once.blocks.map((entry) => entry.status)).to.deep.equal([
      "matched",
      "matched",
      "matched",
      "matched",
    ]);
    expect(once.extraPageBlocks).to.deep.equal([]);
    expect(twice.blocks.map((entry) => entry.status)).to.include("missing");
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

describe("[unit] which compiles read the real settings", () => {
  it("reads them for the loader a viewer's state is built from and for no compile that only checks a spec, as a write does (fails when every spec write reads every settings page)", async () => {
    const read = parseSpec(
      JSON.stringify({
        version: 1,
        pages: [{ id: "home", title: "Home", tree: [] }],
      }),
    );
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    const name = mockupNameSchema.parse("demo");

    const checked = await compileSpecWithModules(name, read.spec);
    const drawn = await compileSpecWithModules(
      name,
      read.spec,
      undefined,
      loadForViewer,
    );

    expect(checked).to.not.have.property("settings");
    expect(drawn.settings?.menu.id).to.equal("settings");
  });
});

describe("[unit] the real settings when one page cannot be read", () => {
  it("leaves out the settings page that fails to read and still lists the menu and every other page (fails when one unreadable page rejects the whole read, and with it the load of every mockup)", async () => {
    class Fine extends PageController("lp-menu-fine", {
      displayName: "Fine",
      category: workspaceSettingsCategory,
    }) {
      static header = block("Header");
    }
    class Unreadable extends PageController("lp-menu-unreadable", {
      displayName: "Unreadable",
      category: workspaceSettingsCategory,
    }) {
      static header = block("Header");
    }
    await registerPage(Fine);
    await registerPage(Unreadable);
    const unreadable = "settings.workspace.lp-menu-unreadable";

    const settings = await readRegisteredSettings((id) =>
      id === unreadable
        ? Promise.reject(new Error("slot resolver boom"))
        : readRegisteredPage(id),
    );

    const ids = settings?.pages.map((page) => page.id) ?? [];
    expect(ids).to.include("settings.workspace.lp-menu-fine");
    expect(ids).to.not.include(unreadable);
    expect(settings?.menu.children.workspace?.childrenOrders).to.include(
      "lp-menu-unreadable",
    );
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
