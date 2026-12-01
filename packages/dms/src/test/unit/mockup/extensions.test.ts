import { expect } from "chai";
import { z } from "zod";
import {
  extensionLayout,
  extensionMenu,
  extensionOrder,
  menuModule,
  targetPlaceholder,
} from "../../../mockup";
import { sketchRefusals } from "../../../mockup/sketch";

const sketchOptions = z.object({ html: z.string(), css: z.string() });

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

  it("lays the groups out around the target's own blocks, before first, after and end following (fails when the target's slot is not between the before and after groups)", () => {
    const layout = extensionLayout(
      extensionOrder([
        { id: "end" },
        { id: "after", after: "t" },
        { id: "before", before: "t" },
      ]),
    );

    expect(ids(layout.pages)).to.deep.equal(["before", "after", "end"]);
    expect(layout.own).to.equal(1);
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

  it("lists any other page in the app's menu (fails when a page that merely contains a module's id leaves it)", () => {
    expect(extensionMenu("orders.list", modules)).to.equal("app");
    expect(extensionMenu("orders.saas", modules)).to.equal("app");
    expect(menuModule("app")).to.equal(undefined);
    expect(menuModule("settings")).to.equal(undefined);
  });
});

describe("[unit] mockup extension placeholder", () => {
  it("is a sketch the frame draws, naming the target (fails when the placeholder holds markup the sketch rules refuse)", () => {
    const placeholder = targetPlaceholder("settings.workspace.members");
    const options = sketchOptions.parse(placeholder.options);

    expect(placeholder.type).to.equal("sketch");
    expect(options.html).to.contain("settings.workspace.members");
    expect(sketchRefusals(options)).to.deep.equal([]);
  });

  it("reads as one phrase with the target id as code and no possessive glued to it (fails when the id is followed by a separate 's own blocks' run)", () => {
    const { html } = sketchOptions.parse(
      targetPlaceholder("settings.workspace.members").options,
    );

    expect(html).to.equal(
      '<div class="own"><span>Blocks of</span><code>settings.workspace.members</code></div>',
    );
    expect(html).to.not.contain("'s own");
  });
});
