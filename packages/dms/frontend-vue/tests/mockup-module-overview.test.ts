import { describe, expect, it } from "vitest";
import type {
  MockupModule,
  MockupPageState,
} from "../layers/dms-ui/app/entries/utils/mockup";
import {
  overviewSectionKey,
  overviewSections,
} from "../layers/dms-ui/app/entries/utils/mockupOverviewSections";
import { specPagePlace } from "../layers/dms-ui/app/entries/utils/mockupPageTree";
import type { MockupSpecPage } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import { mockupPage } from "./helpers/mockup-runtime";
import { customModule } from "./helpers/mockup-module-fixtures";

const SALES = { id: "sales", title: "Sales" };

const FLEET: MockupModule = customModule({
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
});
const MAILING: MockupModule = customModule({
  id: "mailing",
  title: "Mailing",
  icon: "i-ph-envelope-simple",
});

function page(
  id: string,
  place: MockupPageState["place"],
  extra: Partial<MockupPageState> = {},
): MockupPageState {
  return mockupPage({ id, title: id, place, ...extra });
}

const ROOTS = [
  page("home", { kind: "app" }),
  page("orders", { kind: "app" }, { category: "sales" }),
  page("vehicles", { kind: "module", module: "fleet" }),
  page("drivers", { kind: "module", module: "fleet" }),
  page("members-extra", {
    kind: "extension",
    target: "settings.workspace.members",
    menu: "settings",
  }),
  page("billing-extra", {
    kind: "extension",
    target: "mailing.templates",
    menu: { module: "mailing" },
  }),
  page("orders-extra", {
    kind: "extension",
    target: "orders.list",
    menu: "app",
  }),
];

describe("the Overview's rows of pages", () => {
  it("lays out the app's sections first, then a row for each module in the spec's order, then Settings (fails when a module page joins an app row or the order moves)", () => {
    const sections = overviewSections([SALES], [FLEET, MAILING], ROOTS);

    expect(
      sections.map((section) => [
        section.title.module?.id ??
          (section.title.isSettings ? "settings" : section.title.category?.id),
        section.pages.map((entry) => entry.id),
      ]),
    ).toEqual([
      [undefined, ["home", "orders-extra"]],
      ["sales", ["orders"]],
      ["fleet", ["vehicles", "drivers"]],
      ["mailing", ["billing-extra"]],
      ["settings", ["members-extra"]],
    ]);
  });

  it("keys an app section titled Settings apart from the Settings row (fails when two rows of the Overview share a key)", () => {
    const sections = overviewSections(
      [{ id: "settings", title: "Settings" }],
      [],
      ROOTS,
    );
    const keys = sections.map(({ title }) => overviewSectionKey(title));

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("leaves a module that adds no page, and an empty Settings, without a row (fails when an installed module with no page takes room)", () => {
    const sections = overviewSections(
      [],
      [FLEET, MAILING],
      ROOTS.filter((entry) => entry.id === "home"),
    );

    expect(sections.map((section) => section.title)).toEqual([
      { category: undefined },
    ]);
  });
});

describe("the page list's reading of a spec page", () => {
  const spec = (fields: Record<string, string | number>): MockupSpecPage => ({
    id: "p",
    title: "P",
    tree: [],
    ...fields,
  });

  it("reads the module a page is added to and the page it extends, and nothing for a page of the app (fails when a number or an empty field passes as a name)", () => {
    expect(specPagePlace(spec({ module: "fleet" }))).toEqual({
      module: "fleet",
    });
    expect(specPagePlace(spec({ extends: "saas.billing" }))).toEqual({
      extends: "saas.billing",
    });
    expect(specPagePlace(spec({ module: 3, extends: 4 }))).toEqual({});
    expect(specPagePlace(spec({}))).toEqual({});
  });
});
