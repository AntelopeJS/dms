import { expect } from "chai";
import {
  aiConfig,
  applyAiConfig,
  memberMcpServed,
  structureOnly,
} from "../../../ai/config";
import { restoreAiConfig } from "../../helpers/action-tools";

describe("[unit] the ai configuration", () => {
  afterEach(() => {
    restoreAiConfig();
  });

  it("defaults to no Read, no Act and the members' own subscription (fails if a deployment that sets nothing serves agents)", () => {
    expect(applyAiConfig(undefined, false)).to.deep.equal({
      analyst: false,
      actions: false,
      subscription: "member",
    });
    expect(applyAiConfig({}, false)).to.deep.equal(aiConfig());
    expect(memberMcpServed()).to.equal(false);
    expect(structureOnly()).to.equal(false);
  });

  it("refuses actions with analyst false, and says so (fails if an agent may act on data it cannot read)", () => {
    expect(() => applyAiConfig({ actions: true }, false)).to.throw(
      /ai\.actions is true while ai\.analyst is false/,
    );
    expect(() =>
      applyAiConfig({ analyst: false, actions: true }, false),
    ).to.throw(/ai\.actions is true while ai\.analyst is false/);
  });

  it("keeps the configuration it last resolved when it refuses one (fails if a refused value is half applied)", () => {
    const before = applyAiConfig({ analyst: "data", actions: true }, false);
    expect(() => applyAiConfig({ actions: true }, false)).to.throw();
    expect(aiConfig()).to.deep.equal(before);
  });

  it("refuses an unknown value, an unknown key and a wrong type (fails if the schema is not strict)", () => {
    for (const raw of [
      { analyst: "everything" },
      { analyst: true },
      { actions: "yes" },
      { subscription: "shared" },
      { analyts: "data" },
    ]) {
      expect(() => applyAiConfig(raw, false), JSON.stringify(raw)).to.throw(
        /The ai config is invalid/,
      );
    }
  });

  it("accepts each documented value (fails if a documented value is refused)", () => {
    for (const analyst of [false, "structure", "data"] as const) {
      expect(applyAiConfig({ analyst }, false).analyst).to.equal(analyst);
    }
    expect(
      applyAiConfig({ subscription: "server" }, false).subscription,
    ).to.equal("server");
  });

  it("serves members and reads rows by analyst alone (fails if memberMcpServed or structureOnly read another key)", () => {
    applyAiConfig({ analyst: "structure" }, false);
    expect(memberMcpServed()).to.equal(true);
    expect(structureOnly()).to.equal(true);
    applyAiConfig({ analyst: "data" }, false);
    expect(memberMcpServed()).to.equal(true);
    expect(structureOnly()).to.equal(false);
  });

  it("turns analyst false into data and the subscription into the server's in development, and changes nothing else (fails if development keeps agents off or a member's own subscription)", () => {
    expect(applyAiConfig({}, true)).to.deep.equal({
      analyst: "data",
      actions: false,
      subscription: "server",
    });
    expect(
      applyAiConfig({ analyst: "structure", subscription: "member" }, true),
    ).to.deep.equal({
      analyst: "structure",
      actions: false,
      subscription: "server",
    });
    expect(
      applyAiConfig({ analyst: "data", actions: true }, true),
    ).to.deep.equal({ analyst: "data", actions: true, subscription: "server" });
  });

  it("still refuses actions with analyst false in development (fails if the development default hides the invalid pair)", () => {
    expect(() => applyAiConfig({ actions: true }, true)).to.throw(
      /ai\.actions is true while ai\.analyst is false/,
    );
  });
});
