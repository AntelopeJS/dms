import { expect } from "chai";
import type { TableViewSettings } from "@antelopejs/interface-dms-builder";
import {
  ConfigureBlock,
  ConfigureTableView,
} from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  configure,
  editOrdersPage,
  freshMappedApp,
  installShopCatalog,
  ordersPage,
  pageSource,
  refusal,
  removeShopCatalog,
} from "./helpers/table-view-shop";
import { OP_TIMEOUT } from "./mapped-database";

async function setOnTable(
  patch: Parameters<typeof ConfigureBlock>[1],
): Promise<void> {
  expectOk(
    await ConfigureBlock(`${(await ordersPage()).ref}#table`, patch),
    "ConfigureBlock",
  );
}

/** Applies the settings and answers the messages of the settings they dropped. */
async function dropped(settings: TableViewSettings): Promise<string[]> {
  const result = await configure(settings);
  return (result.warnings ?? [])
    .filter((warning) => warning.code === "setting_dropped")
    .map((warning) => warning.message);
}

const BOARD_VIEW = { id: "board", label: "Board", display: "kanban" } as const;

function dropsWhatNamesTheDisplay(): void {
  it("takes the display off the views that open on it, and keeps the rest of them", async () => {
    await configure({
      kanban: { groupBy: "status" },
      cards: {},
      views: {
        items: [
          { ...BOARD_VIEW, search: "late" },
          { id: "tiles", label: "Tiles", display: "cards" },
        ],
        layout: "strip",
      },
    });

    expect(await dropped({ kanban: null })).to.deep.equal([
      'the table no longer offers the kanban display, so the view "board" no longer opens on it',
    ]);
    const source = await pageSource();
    expect(source).to.include('id: "board", label: "Board", search: "late"');
    expect(source).to.include('id: "tiles", label: "Tiles", display: "cards"');
    expect(source).to.include('layout: "strip"');
    expect(source).to.not.include("kanban");
  });

  it("takes off the display phones open on", async () => {
    await configure({ kanban: { groupBy: "status" } });
    await setOnTable({ mobileDisplay: "kanban" });

    expect(await dropped({ kanban: null })).to.deep.equal([
      "the table no longer offers the kanban display, so phones no longer open on it",
    ]);
    expect(await pageSource()).to.not.include("mobileDisplay");
  });

  it("takes the display out of the list the table orders its displays with", async () => {
    await configure({ kanban: { groupBy: "status" }, cards: {} });
    await setOnTable({
      displays: [{ id: "kanban" }, { id: "table" }, { id: "cards" }],
      defaultDisplay: "kanban",
    });

    expect(await dropped({ kanban: null })).to.have.length(1);

    const source = await pageSource();
    expect(source).to.include('displays: [{ id: "table" }, { id: "cards" }]');
    expect(source).to.not.include("kanban");
  });

  it("goes back to the grid when the last display listed is removed, instead of listing none", async () => {
    await setOnTable({ displays: [{ id: "cards" }] });

    await configure({ cards: null });

    expect(await pageSource()).to.not.include("displays");
  });

  it("leaves the views and the display of phones alone when the call removes no display they name", async () => {
    await configure({
      kanban: { groupBy: "status" },
      cards: {},
      views: { items: [BOARD_VIEW] },
    });
    await setOnTable({ mobileDisplay: "kanban" });

    expect(await dropped({ cards: null, grouped: null })).to.deep.equal([]);

    const source = await pageSource();
    expect(source).to.include('display: "kanban"');
    expect(source).to.include('mobileDisplay: "kanban"');
  });
}

function refusesReferencesInCode(): void {
  it("refuses to remove a display while the views, the default display or the display of phones is code, and writes nothing", async () => {
    await configure({
      kanban: { groupBy: "status" },
      defaultDisplay: "kanban",
      views: { items: [BOARD_VIEW] },
    });
    await setOnTable({ mobileDisplay: "kanban" });
    const literals = {
      views: 'label: "Board"',
      defaultDisplay: 'defaultDisplay: "kanban"',
      mobileDisplay: 'mobileDisplay: "kanban"',
    };
    for (const [option, literal] of Object.entries(literals)) {
      const code = literal.replace(/"(\w+)"/, '(["$1"] as const)[0]');
      await editOrdersPage((text) => text.replace(literal, code));
      const before = await pageSource();
      expect(
        refusal(
          await ConfigureTableView((await ordersPage()).ref, { kanban: null }),
        ),
        option,
      )
        .to.include('"/kanban"')
        .and.include(`${option} option is written in code`);
      expect(await pageSource()).to.equal(before);
      await editOrdersPage((text) => text.replace(code, literal));
    }
  });

  it("removes the display once the call replaces the views written in code", async () => {
    await configure({
      kanban: { groupBy: "status" },
      views: { items: [BOARD_VIEW] },
    });
    await editOrdersPage((text) =>
      text.replace('label: "Board"', 'label: ["Board"].join("")'),
    );

    await configure({
      kanban: null,
      views: { items: [{ id: "all", label: "All" }] },
    });

    const source = await pageSource();
    expect(source).to.not.include("kanban");
    expect(source).to.include(
      'views: { items: [{ id: "all", label: "All" }] }',
    );
  });
}

describe("removing a display from a table page removes what names it: left behind, a view, the display of phones or an empty list of displays stops the page from registering", function () {
  this.timeout(OP_TIMEOUT);

  before(installShopCatalog);

  beforeEach(freshMappedApp);

  after(removeShopCatalog);

  dropsWhatNamesTheDisplay();
  refusesReferencesInCode();
});
