import { expect } from "chai";
import {
  type ExtensionSlot,
  extensionMenu,
  extensionOrder,
  menuModule,
  targetModule,
  planExtensions,
} from "../../../mockup";
import { liveBlock } from "../../helpers/mockup-modules";

interface Extension {
  id: string;
  before?: string;
  after?: string;
  order?: number;
}

const ids = (pages: readonly Extension[]): string[] =>
  pages.map((page) => page.id);

describe("[unit] mockup page extension ordering", () => {
  it("splits the pages into the before, after and end groups by their anchor (fails when an unanchored page lands before the target's blocks or a before page lands after)", () => {
    const groups = extensionOrder([
      { id: "tail" },
      { id: "head", before: "table" },
      { id: "foot", after: "table" },
    ]);

    expect(ids(groups.before)).to.deep.equal(["head"]);
    expect(ids(groups.after)).to.deep.equal(["foot"]);
    expect(ids(groups.end)).to.deep.equal(["tail"]);
  });

  it("orders a group by ascending order, a missing one counting as 0 (fails when the order is read as spec order, or a missing order sorts last)", () => {
    const groups = extensionOrder([
      { id: "b", before: "table", order: 5 },
      { id: "a", before: "table" },
      { id: "c", before: "table", order: -1 },
    ]);

    expect(ids(groups.before)).to.deep.equal(["c", "a", "b"]);
  });

  it("breaks an equal order by page id, not by spec order (fails when equal orders keep the spec's order)", () => {
    const groups = extensionOrder([
      { id: "zeta", after: "table", order: 1 },
      { id: "alpha", after: "table", order: 1 },
      { id: "mid", after: "table", order: 1 },
    ]);

    expect(ids(groups.after)).to.deep.equal(["alpha", "mid", "zeta"]);
  });

  it("keeps the spec's order for pages that tie on order and id, and never mutates its input (fails when the sort reorders equal pages or sorts in place)", () => {
    const tied: Extension[] = [
      { id: "same", order: 0, before: "x" },
      { id: "same", order: 0, before: "y" },
    ];
    const input = [...tied];

    const groups = extensionOrder(input);

    expect(groups.before.map((page) => page.before)).to.deep.equal(["x", "y"]);
    expect(input).to.deep.equal(tied);
  });

  it("treats a page with both anchors as a before page (fails when it is listed in two groups or dropped)", () => {
    const groups = extensionOrder([{ id: "both", before: "a", after: "b" }]);

    expect(ids(groups.before)).to.deep.equal(["both"]);
    expect(groups.after).to.deep.equal([]);
  });
});

/** The slots as readable text: `page:<id>` for an extending page, the block's key, and a block's children in brackets. */
function drawnOrder(slots: ExtensionSlot<Extension>[]): string[] {
  return slots.map((slot) =>
    slot.kind === "page"
      ? `page:${slot.page.id}`
      : slot.slots.length > 0
        ? `${slot.block.id}[${drawnOrder(slot.slots).join(",")}]`
        : slot.block.id,
  );
}

describe("[unit] mockup page extension plan", () => {
  const target = {
    components: [
      liveBlock("header"),
      liveBlock("content", [liveBlock("tasks"), liveBlock("notes")]),
      liveBlock("footer"),
    ],
  };

  it("puts each page before or after the own block it anchors on, and the unanchored last (fails when the anchor is read as an index, or a group lands after the wrong block)", () => {
    const plan = planExtensions(target, [
      { id: "tail" },
      { id: "after-header", after: "header" },
      { id: "before-footer", before: "footer" },
      { id: "before-header", before: "header" },
    ]);

    expect(drawnOrder(plan.slots)).to.deep.equal([
      "page:before-header",
      "header",
      "page:after-header",
      "content[tasks,notes]",
      "page:before-footer",
      "footer",
      "page:tail",
    ]);
    expect(plan.unknown).to.deep.equal([]);
  });

  it("orders pages on one anchor by order, then id, then spec order, whichever side they are on (fails when the sort looks at the side or the spec order)", () => {
    const plan = planExtensions(target, [
      { id: "z", before: "footer", order: 1 },
      { id: "a", before: "footer", order: 1 },
      { id: "m", before: "footer" },
      { id: "x-after", after: "footer", order: 2 },
      { id: "y-after", after: "footer", order: -2 },
    ]);

    expect(drawnOrder(plan.slots).slice(-6)).to.deep.equal([
      "page:m",
      "page:a",
      "page:z",
      "footer",
      "page:y-after",
      "page:x-after",
    ]);
  });

  it("places a dotted anchor around that child inside its block, as the runtime nests it (fails when a nested page leaves its parent block or lands after the wrong sibling)", () => {
    const plan = planExtensions(target, [
      { id: "above", before: "content.tasks" },
      { id: "below", after: "content.tasks" },
      { id: "last", after: "content.notes" },
    ]);

    expect(drawnOrder(plan.slots)).to.deep.equal([
      "header",
      "content[page:above,tasks,page:below,notes,page:last]",
      "footer",
    ]);
  });

  it("appends a page whose anchor the target lacks, naming the anchors offered where the walk stopped (fails when the page is dropped, or the known anchors are the whole page's)", () => {
    const plan = planExtensions(target, [
      { id: "typo", before: "heder" },
      { id: "deep", after: "content.nope" },
      { id: "ok", after: "header" },
    ]);

    expect(drawnOrder(plan.slots)).to.deep.equal([
      "header",
      "page:ok",
      "content[tasks,notes]",
      "footer",
      "page:deep",
      "page:typo",
    ]);
    expect(
      plan.unknown.map(({ page, side, anchor, known }) => [
        page.id,
        side,
        anchor,
        known,
      ]),
    ).to.deep.equal([
      ["deep", "after", "content.nope", ["content.tasks", "content.notes"]],
      ["typo", "before", "heder", ["header", "content", "footer"]],
    ]);
  });

  it("lists the extending pages alone, before group, after group, then the rest, when the project registers no target (fails when the pages are dropped or lose the group order)", () => {
    const plan = planExtensions(undefined, [
      { id: "rest" },
      { id: "after", after: "t" },
      { id: "before", before: "t" },
    ]);

    expect(drawnOrder(plan.slots)).to.deep.equal([
      "page:before",
      "page:after",
      "page:rest",
    ]);
    expect(plan.unknown).to.deep.equal([]);
  });
});

describe("[unit] mockup page extension menu", () => {
  const modules = new Set(["saas", "fleet"]);

  it("lists a settings page in Settings, whichever module's name it starts with (fails when settings of a module's page go to the module)", () => {
    expect(extensionMenu("settings.workspace.members", modules)).to.equal(
      "settings",
    );
    expect(extensionMenu("settings.saas.billing", modules)).to.equal(
      "settings",
    );
  });

  it("lists a page whose first segment is a listed module's id in that module (fails when the module is guessed from the last segment or an unlisted one counts)", () => {
    expect(extensionMenu("saas.billing", modules)).to.deep.equal({
      module: "saas",
    });
    expect(menuModule(extensionMenu("fleet.vehicles.list", modules))).to.equal(
      "fleet",
    );
    expect(extensionMenu("mailing.templates", modules)).to.equal("app");
  });

  it("lists a registered module page in its module, listed or not (fails when the module is read from the first segment, which is `modules`)", () => {
    expect(
      extensionMenu("modules.saas.overview.dashboard", modules),
    ).to.deep.equal({ module: "saas" });
    expect(extensionMenu("modules.mailing.templates", modules)).to.deep.equal({
      module: "mailing",
    });
    expect(targetModule("modules.saas.overview.dashboard")).to.equal("saas");
    expect(targetModule("fleet.vehicles.list")).to.equal("fleet");
  });

  it("lists any other page in the app's menu (fails when a page that merely contains a module's id leaves it)", () => {
    expect(extensionMenu("orders.list", modules)).to.equal("app");
    expect(extensionMenu("orders.saas", modules)).to.equal("app");
    expect(menuModule("app")).to.equal(undefined);
    expect(menuModule("settings")).to.equal(undefined);
  });
});
