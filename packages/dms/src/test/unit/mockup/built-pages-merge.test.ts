import type { PageStructure } from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import {
  type JsonObject,
  type MockupSpec,
  mockupNameSchema,
  specSchema,
  withBuiltPages,
} from "../../../mockup";
import { builtPage, CATEGORIES, stubPages } from "../../helpers/live-page";

/** The project's pages, listed out of the menu's order, its Home away from `/`. */
const APP: PageStructure[] = [
  builtPage("/orders", "sales", 1, { id: "orders" }),
  builtPage("/reports", "pages", 1, { id: "reports" }),
  builtPage("/home", "pages", 0, { id: "home" }),
];

const NAME = mockupNameSchema.parse("clients");

/** The AI's own page. */
const CLIENTS: JsonObject = {
  id: "clients",
  title: "Clients",
  description: "Lists the clients.",
  category: "billing",
  tree: [],
};

/** A spec as the AI writes it: its own pages only, none of the app's. */
const AI_SPEC: JsonObject = {
  version: 1,
  title: "Clients",
  categories: [{ id: "billing", title: "Billing" }],
  pages: [CLIENTS],
};

function parsed(spec: JsonObject): MockupSpec {
  return specSchema.parse(spec);
}

describe("[unit] withBuiltPages: a spec the AI wrote starts from the app's pages", () => {
  const live = stubPages(APP, undefined, CATEGORIES);

  it("adds every page the project built, linked and in menu order under its section, and keeps the AI's pages as written (fails when an AI-written spec keeps its own pages alone, or a built page lands unlinked or out of order)", async () => {
    const spec = parsed(await withBuiltPages(AI_SPEC, NAME, live));

    expect(spec.pages.map(({ id }) => id)).to.deep.equal([
      "clients",
      "home",
      "reports",
      "orders",
    ]);
    expect(spec.pages.map(({ livePage }) => livePage?.ref)).to.deep.equal([
      undefined,
      "/home",
      "/reports",
      "/orders",
    ]);
    expect(spec.pages.at(-1)?.category).to.equal("sales");
    expect(spec.categories?.map(({ id }) => id)).to.deep.equal([
      "billing",
      "sales",
    ]);
    expect(spec.pages[0]).to.deep.equal(parsed(AI_SPEC).pages[0]);
  });

  it("adds no page the spec already copies or extends, and answers the very spec once it holds them all (fails when a copied or extended page is drawn twice, or a second pass rewrites the spec)", async () => {
    const first = await withBuiltPages(
      {
        ...AI_SPEC,
        pages: [
          CLIENTS,
          {
            id: "my-orders",
            title: "Orders, tagged",
            extends: "sales.orders",
            tree: [],
          },
        ],
      },
      NAME,
      live,
    );
    const ids = parsed(first).pages.map(({ id }) => id);

    expect(ids).to.deep.equal(["clients", "my-orders", "home", "reports"]);
    expect(await withBuiltPages(first, NAME, live)).to.equal(first);
  });
});
