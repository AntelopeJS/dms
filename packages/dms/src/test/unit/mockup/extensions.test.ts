import { expect } from "chai";
import {
  type ExtensionSlot,
  extensionMenu,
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
