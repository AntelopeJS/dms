import { expect } from "chai";
import type { JsonObject } from "../../../mockup";
import { compiled, spec, table } from "../../helpers/mockup-issues";

const AT = "/pages/0/tree/0/options";

function pathsOf(options: JsonObject): string[] {
  return compiled(spec([table(options)])).map(({ path }) => path);
}

describe("[unit] mockup tables: options only code can give", () => {
  const COMPONENT = { componentName: "shop-card", options: {} };

  it("refuses a component at the option holding it (fails when the author reads the factory's serializeSync error)", () => {
    const holders: [JsonObject, string][] = [
      [{ card: { component: COMPONENT } }, "/card/component"],
      [{ expandable: { component: COMPONENT } }, "/expandable/component"],
      [
        { displays: [{ id: "shop:map", label: "Map", component: COMPONENT }] },
        "/displays/0/component",
      ],
      [
        { emptyStates: { firstRun: { title: "None", component: COMPONENT } } },
        "/emptyStates/firstRun/component",
      ],
    ];

    for (const [options, at] of holders) {
      expect(pathsOf(options)).to.deep.equal([`${AT}${at}`]);
    }
  });

  it("refuses a button and a row action that open a component, name no target or an unknown one, and takes a page target (fails when a toolbar button's target is not read)", () => {
    const button = (action: JsonObject): JsonObject => ({
      customButtons: [{ label: "Go", ...action }],
    });
    const row = (action: JsonObject): JsonObject => ({
      rowActions: { custom: [{ label: "Go", ...action }] },
    });
    const opens = (type: string) => ({
      target: { type, component: COMPONENT },
    });
    const type = "/target/type";

    expect(pathsOf(button(opens("drawer")))).to.deep.equal([
      `${AT}/customButtons/0${type}`,
    ]);
    expect(pathsOf(row(opens("modal")))).to.deep.equal([
      `${AT}/rowActions/custom/0${type}`,
    ]);
    expect(pathsOf(button({}))).to.deep.equal([`${AT}/customButtons/0/target`]);
    expect(pathsOf(button({ target: { type: "nope" } }))).to.deep.equal([
      `${AT}/customButtons/0${type}`,
    ]);
    expect(
      pathsOf(button({ target: { type: "page", url: "page:home" } })),
    ).to.deep.equal([]);
  });
});
