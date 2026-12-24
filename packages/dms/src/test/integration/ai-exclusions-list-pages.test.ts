import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { Grid } from "@antelopejs/interface-dms/base";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { TableView } from "@antelopejs/interface-dms/base/table-view";
import {
  internal as pageInternal,
  PageMetadata,
  RegisterPage,
  RootPageController,
} from "@antelopejs/interface-dms/page";
import { expect } from "chai";
import { z } from "zod";
import {
  AI_EXCLUSIONS_ROUTE,
  clientOf,
  freshTenantId,
  hideFromAi,
  newMember,
  type Person,
} from "../helpers/data-tools";
import { resetDatabase } from "../helpers/db";

const TEST_TIMEOUT_MS = 60_000;
const HIDDEN_ROUTE = "/api/exclusions-list/hidden";
const OTHER_ROUTE = "/api/exclusions-list/other";

const Entries = z.object({
  results: z.array(
    z.object({
      route: z.string(),
      tables: z.array(z.string()),
      fields: z.array(z.string()),
      status: z.string(),
    }),
  ),
});

const builtPages: string[] = [];

function tableOver(page: string, fetchUrl: string) {
  return TableView.fromSource({
    fetchUrl,
    columns: {
      amount: { name: "Amount", type: new DefaultDataTypes.NumberType() },
    },
  }).onFilter((_permissions, options) => {
    builtPages.push(page);
    return options;
  });
}

class PlainPage extends RootPageController("exclusions-list-plain", {
  displayName: "Plain",
}) {
  static content = tableOver("plain", HIDDEN_ROUTE);
}

class NestedPage extends RootPageController("exclusions-list-nested", {
  displayName: "Nested",
}) {
  static content = Grid().child(
    "table",
    tableOver("nested", `${HIDDEN_ROUTE}?state=open`),
  );
}

class OtherPage extends RootPageController("exclusions-list-other", {
  displayName: "Other",
}) {
  static content = tableOver("other", OTHER_ROUTE);
}

const PAGES: ControllerClass[] = [PlainPage, NestedPage, OtherPage];

async function listed(person: Person) {
  const answer = await clientOf(person).get(`${AI_EXCLUSIONS_ROUTE}/entries`);
  return Entries.parse(answer.data).results;
}

describe("[integration] the list of the fields hidden from AI", function () {
  this.timeout(TEST_TIMEOUT_MS);
  before(async () => {
    await resetDatabase();
    for (const page of PAGES) RegisterPage()(page);
  });

  beforeEach(() => {
    builtPages.length = 0;
  });

  after(() => {
    for (const page of PAGES) {
      const { pageInfo } = GetMetadata(page, PageMetadata);
      if (pageInfo) pageInternal.RegisterPage.unregister(pageInfo);
    }
  });

  it("builds no page while the workspace hides no field (fails when an empty list looks the pages up)", async () => {
    const owner = await newMember(freshTenantId("list-none"), "owner");

    expect(await listed(owner)).to.deep.equal([]);
    expect(builtPages).to.deep.equal([]);
  });

  it("names every table over a hidden route, a nested one included, and builds no other page (fails when the list builds every page, or looks for tables at the root of a page only)", async () => {
    const owner = await newMember(freshTenantId("list-one"), "owner");
    await hideFromAi(owner, HIDDEN_ROUTE, ["amount"]);

    expect(await listed(owner)).to.deep.equal([
      {
        route: HIDDEN_ROUTE,
        tables: ["Plain", "Nested"],
        fields: ["Amount"],
        status: "active",
      },
    ]);
    expect([...builtPages].sort()).to.deep.equal(["nested", "plain"]);
  });
});
