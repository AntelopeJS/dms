import { ImplementInterface } from "@antelopejs/interface-core";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import * as implementation from "../../../implementations/dms-builder";
import { callTool, DesignAnswerSchema } from "../../helpers/design-tools";
import {
  createDesignFixture,
  designFileNames,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "../builder/helpers/design-harness";

describe("[unit] the design tools on the color modes", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    ImplementInterface(Builder, implementation);
  });

  beforeEach(() => {
    createDesignFixture();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("design_update writes theme.colorModes, design_get answers the compiled modes, and null gives back both (fails when the list is dropped on the way to theme.json or the compile)", async () => {
    const written = await callTool("design_update", {
      action: "Make the system dark only",
      theme: { colorModes: ["dark"] },
    });
    expect(written.isError, written.text).to.equal(false);
    const dark = DesignAnswerSchema.parse(
      JSON.parse((await callTool("design_get", {})).text),
    ).data;
    expect(dark.document?.theme.colorModes).to.deep.equal(["dark"]);
    expect(dark.compiled.colorModes).to.deep.equal(["dark"]);
    const cleared = await callTool("design_update", {
      action: "Support both modes again",
      theme: { colorModes: null },
    });
    expect(cleared.isError, cleared.text).to.equal(false);
    const both = DesignAnswerSchema.parse(
      JSON.parse((await callTool("design_get", {})).text),
    ).data;
    expect(both.document?.theme).to.not.have.property("colorModes");
    expect(both.compiled.colorModes).to.deep.equal(["light", "dark"]);
  });

  it("design_update refuses an empty colorModes list and an unknown mode, and writes nothing", async () => {
    for (const colorModes of [[], ["sepia"], ["dark", "dark"]]) {
      const refused = await callTool("design_update", {
        action: "Pick the modes",
        theme: { colorModes },
      });
      expect(refused.isError, JSON.stringify(colorModes)).to.equal(true);
    }
    expect(designFileNames()).to.deep.equal([]);
  });
});
