import { describe, expect, it } from "vitest";
import { parseMockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import { applyStatePatch } from "../layers/dms-ui/app/entries/utils/mockupStatePatch";
import { mockupState } from "./helpers/mockup-runtime";

const BANNER = {
  componentName: "SeatQuotaBanner",
  module: "saas",
  moduleTitle: "$saas.title",
  name: "Seat quota",
  description: "Warns when the seats run out",
  icon: "i-ph-users",
  level: "molecule",
  madeOf: ["button", "Card"],
};

const stateWith = (moduleComponents: Parameters<typeof parseMockupState>[0]) =>
  parseMockupState({ ...mockupState(), moduleComponents });

describe("the module components of the mockup state", () => {
  it("reads each component with its module, its level and its madeOf (fails when a field of a card is cut away on the way in)", () => {
    expect(stateWith([BANNER])?.moduleComponents).toEqual([BANNER]);
  });

  it("stays absent when no module registers one (fails when an absent list becomes an empty one a patch would then diff)", () => {
    expect(parseMockupState(mockupState())).not.toHaveProperty(
      "moduleComponents",
    );
  });

  it("keeps a component whose level or madeOf is malformed, minus that field (fails when one wrong field refuses the whole mockup state)", () => {
    const state = stateWith([{ ...BANNER, level: "galaxy", madeOf: [1] }]);

    expect(state?.moduleComponents).toEqual([
      {
        componentName: "SeatQuotaBanner",
        module: "saas",
        moduleTitle: "$saas.title",
        name: "Seat quota",
        description: "Warns when the seats run out",
        icon: "i-ph-users",
      },
    ]);
  });

  it("refuses a component with no module or no component name (fails when a card nobody can file under a module is let through)", () => {
    expect(stateWith([{ ...BANNER, module: undefined }])).toBeUndefined();
    expect(stateWith([{ ...BANNER, componentName: 3 }])).toBeUndefined();
    expect(stateWith({ BANNER })).toBeUndefined();
  });

  it("is a field a patch of the state sets (fails when a change of the module components is dropped by the stream and the cards go stale)", () => {
    const state = mockupState();
    const next = applyStatePatch(state, {
      from: state.revision,
      revision: state.revision + 1,
      set: { moduleComponents: [{ ...BANNER, level: "molecule" }] },
    });

    expect(next?.moduleComponents?.map((entry) => entry.componentName)).toEqual(
      ["SeatQuotaBanner"],
    );
  });
});
