import Ajv2020 from "ajv/dist/2020";
import { expect } from "chai";
import {
  compileSpec,
  type JsonObject,
  type MockupPageState,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import {
  liveBlock,
  livePages,
  registeredPage,
} from "../../helpers/mockup-modules";
import { MOCKUP_SPEC_SCHEMA } from "../../helpers/mockup-spec-schema";

const NAME = mockupNameSchema.parse("settings");
const MEMBERS = "settings.workspace.members";

const validate = new Ajv2020({ validateFormats: false }).compile(
  MOCKUP_SPEC_SCHEMA,
);

function page(id: string, extra: JsonObject = {}): JsonObject {
  return { id, title: id, tree: [], ...extra };
}

function specOf(pages: JsonObject[], rest: JsonObject = {}): JsonObject {
  return { version: 1, pages, ...rest };
}

function issuesOf(spec: JsonObject): Array<{ path: string; message: string }> {
  const read = parseSpec(JSON.stringify(spec));
  return read.ok ? [] : read.issues;
}

function pagesOf(spec: JsonObject): MockupPageState[] {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(NAME, read.spec).pages;
}

function pageOf(spec: JsonObject, id: string): MockupPageState {
  const found = pagesOf(spec).find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no page ${id}`);
  return found;
}

describe("[unit] mockup settings pages", () => {
  describe("where a settings page lives", () => {
    it("is under the settings, and an app page stays in the app (fails when `settings` is an unknown key, or every page lands in the settings)", () => {
      const spec = specOf([
        page("home"),
        page("notifications", { settings: true }),
      ]);

      expect(issuesOf(spec)).to.deep.equal([]);
      expect(pageOf(spec, "home").place).to.deep.equal({ kind: "app" });
      expect(pageOf(spec, "notifications").place).to.deep.equal({
        kind: "settings",
      });
    });

    it("keeps a settings page out of the category menu: it has no category in its state (fails when the category of the app's menu is copied onto it)", () => {
      const spec = specOf([page("notifications", { settings: true })], {
        categories: [{ id: "shop", title: "Shop" }],
      });

      expect(pageOf(spec, "notifications")).to.not.have.property("category");
    });

    it("carries the settings to its sub-pages, as a module's page does (fails when a detail page of a settings page is drawn in the app's menu)", () => {
      const spec = specOf([
        page("webhooks", { settings: true }),
        page("webhook", { parent: "webhooks", route: ":id", menu: false }),
      ]);

      expect(pageOf(spec, "webhook").place).to.deep.equal({ kind: "settings" });
    });

    it("leaves a page that extends an existing settings page an extension, whatever its place says (fails when `extends` is read as a settings page of the spec)", () => {
      const spec = specOf(
        [page("seats", { extends: "settings.workspace.members" })],
        { modules: ["saas"] },
      );

      expect(pageOf(spec, "seats").place).to.deep.equal({
        kind: "extension",
        target: "settings.workspace.members",
        menu: "settings",
      });
    });
  });

  describe("the layout of a settings page", () => {
    it("is SettingsLayout when the page names none (fails when a settings page is drawn in the dashboard frame)", () => {
      const spec = specOf([
        page("notifications", { settings: true }),
        page("home"),
      ]);

      expect(pageOf(spec, "notifications").layout).to.deep.equal({
        type: "settings",
      });
      expect(pageOf(spec, "home")).to.not.have.property("layout");
    });

    it("is the layout the page names, as the real SettingsLayout opt-out is (fails when the default settings layout overwrites an explicit one)", () => {
      const named = (layout: JsonObject | string) =>
        pageOf(specOf([page("billing", { settings: true, layout })]), "billing")
          .layout;

      expect(named("empty")).to.deep.equal({ type: "empty" });
      expect(
        named({ type: "settings", options: { hideHeader: true } }),
      ).to.deep.equal({ type: "settings", options: { hideHeader: true } });
      expect(named("default")).to.deep.equal({ type: "default" });
    });

    it("is a custom layout of the spec when the page names one (fails when the settings default replaces a custom layout)", () => {
      const spec = specOf(
        [
          page("billing", {
            settings: true,
            layout: { type: "custom", id: "wide" },
          }),
        ],
        {
          layouts: [
            { id: "wide", title: "Wide", footer: { html: "<p>f</p>" } },
          ],
        },
      );

      expect(pageOf(spec, "billing").layout).to.include({
        type: "custom",
        id: "wide",
      });
    });

    it("is the layout the extended page is served in for a page that extends one: SettingsLayout for a real settings page, none for a page in another layout or no module registers (fails when an extension of a real settings page loses the settings navigation, or every Settings extension is drawn in SettingsLayout)", () => {
      const served = (layout: string): MockupPageState | undefined => {
        const read = parseSpec(
          JSON.stringify(specOf([page("seats", { extends: MEMBERS })])),
        );
        if (!read.ok) throw new Error(JSON.stringify(read.issues));
        const target = registeredPage(MEMBERS, [liveBlock("table")], {
          layout,
        });
        return compileSpec(NAME, read.spec, undefined, livePages(target))
          .pages[0];
      };
      const spec = specOf([page("seats", { extends: MEMBERS })], {
        modules: ["saas"],
      });

      expect(served("dms-settings-layout")?.layout).to.deep.equal({
        type: "settings",
      });
      expect(served("dms-default-layout")).to.not.have.property("layout");
      expect(pageOf(spec, "seats")).to.not.have.property("layout");
    });
  });
});

describe("[unit] mockup settings pages, what they may not also set", () => {
  it("refuses `category`, `module` and `extends`, each at `settings` (fails when a settings page may also sit in a section, a module or an existing page)", () => {
    const refused: Array<[JsonObject, JsonObject]> = [
      [{ category: "shop" }, { categories: [{ id: "shop", title: "Shop" }] }],
      [{ module: "fleet" }, { modules: [{ id: "fleet", title: "Fleet" }] }],
      [{ extends: "settings.workspace.members" }, { modules: ["saas"] }],
    ];
    for (const [fields, rest] of refused) {
      const paths = issuesOf(
        specOf([page("notifications", { settings: true, ...fields })], rest),
      ).map((issue) => issue.path);

      expect(paths, JSON.stringify(fields)).to.include("/pages/0/settings");
    }
  });

  it("names the field in the message, so the fix is the field (fails when the issue is the same sentence for each field)", () => {
    const issues = issuesOf(
      specOf([page("a", { settings: true, category: "shop" })], {
        categories: [{ id: "shop", title: "Shop" }],
      }),
    );

    expect(issues).to.have.length(1);
    expect(issues[0]?.path).to.equal("/pages/0/settings");
    expect(issues[0]?.message).to.contain("category");
  });

  it("does not touch a page that sets none of them (fails when `settings` alone is an issue)", () => {
    expect(
      issuesOf(specOf([page("a", { settings: true, icon: "i-ph-bell" })])),
    ).to.deep.equal([]);
  });

  it("takes only true: `settings: false` is no page of the settings, in the zod model and in the JSON Schema alike (fails when a boolean is read as a flag)", () => {
    const spec = specOf([page("a", { settings: false })]);

    expect(issuesOf(spec).map((issue) => issue.path)).to.deep.equal([
      "/pages/0/settings",
    ]);
    expect(validate(spec)).to.equal(false);
    expect(validate(specOf([page("a", { settings: true })]))).to.equal(true);
  });

  it("refuses a page that extends a settings page of the spec, by its full id, at its extends (fails when only the bare ids of the spec's pages are refused)", () => {
    const spec = specOf([
      page("notifications", { settings: true }),
      page("more", { extends: "settings.notifications" }),
    ]);

    expect(issuesOf(spec).map((issue) => issue.path)).to.deep.equal([
      "/pages/1/extends",
    ]);
  });
});

describe("[unit] mockup settings pages, their generated form pages", () => {
  it("draws the form pages a settings page's table opens in the settings layout too, as every page under settingsCategory is (fails when a generated page keeps the dashboard frame)", () => {
    const spec = specOf([
      page("senders", {
        settings: true,
        fixtures: { senders: [{ _id: "s1", name: "Shop" }] },
        tree: [
          {
            type: "TableView",
            options: {
              caption: "Senders",
              fetchUrl: "fixture:senders",
              columns: { name: { name: "Name", type: "string", order: 1 } },
              rowActions: { add: true, edit: true },
              formContainer: { type: "page" },
            },
          },
        ],
      }),
    ]);

    const generated = pagesOf(spec).filter((entry) => entry.generated);
    expect(generated).to.have.length.greaterThan(0);
    for (const entry of generated) {
      expect(entry.layout, entry.id).to.deep.equal({ type: "settings" });
    }
  });
});
