import { expect } from "chai";
import {
  AddFrontendModule,
  GetFrontendModules,
} from "../../../../implementations/dms/page";
import { suiteFrontendLayer } from "../../../helpers/frontend-suite-layer";
import { FrontendModulesChanged } from "@antelopejs/interface-dms/page";
import { isObject } from "@antelopejs/interface-dms/utils/internal/type-check";

const RENDERER = { name: "metadata-test", version: "1" };
const LOWER_PRIORITY = -2;
const HIGHER_PRIORITY = 8;

describe("[unit] frontend module metadata", () => {
  const layer = suiteFrontendLayer();

  it("returns ordered public source snapshots without exposing mutable registration state", () => {
    for (const priority of [HIGHER_PRIORITY, LOWER_PRIORITY]) {
      AddFrontendModule({
        name: `metadata-${priority}`,
        sourcePath: layer,
        renderer: new Proxy(RENDERER, {}),
        priority,
        options: new Proxy({ locale: new Proxy({ editable: true }, {}) }, {}),
        privateOptions: { secret: "must-not-be-returned" },
      });
    }
    const modules = GetFrontendModules().filter(
      (module) => module.renderer.name === RENDERER.name,
    );
    expect(modules.map((module) => module.priority)).to.deep.equal([
      LOWER_PRIORITY,
      HIGHER_PRIORITY,
    ]);
    expect(modules[0]).to.not.have.property("privateOptions");
    expect(modules[0].sourcePath).to.equal(layer);
    const locale = modules[0].options.locale;
    if (!locale || !isObject(locale) || Array.isArray(locale)) {
      throw new Error("Expected nested locale options");
    }
    locale.editable = false;
    modules[0].renderer.name = "mutated";
    const original = GetFrontendModules().find(
      (module) => module.name === `metadata-${LOWER_PRIORITY}`,
    );
    expect(original?.options).to.deep.equal({ locale: { editable: true } });
    expect(original?.renderer).to.deep.equal(RENDERER);
  });
});

describe("[unit] frontend modules changed event", () => {
  const layer = suiteFrontendLayer();

  it("fires when a module registers its frontend", () => {
    let fired = 0;
    const onChange = () => {
      fired += 1;
    };
    FrontendModulesChanged.register(onChange);
    try {
      AddFrontendModule({
        name: "metadata-event",
        sourcePath: layer,
        renderer: RENDERER,
      });
    } finally {
      FrontendModulesChanged.unregister(onChange);
    }
    expect(fired).to.equal(1);
    expect(
      GetFrontendModules().some((module) => module.name === "metadata-event"),
    ).to.equal(true);
  });
});
