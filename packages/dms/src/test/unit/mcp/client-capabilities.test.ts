import { expect } from "chai";
import {
  declaresCapability,
  ELICITATION_CAPABILITY,
  USER_CONTENT_CAPABILITY,
} from "../../../mcp/bridge";

describe("[unit] the client capabilities header", () => {
  it("reads the capability it is asked for in a comma-separated list, whatever its case or spacing", () => {
    expect(
      declaresCapability("elicitation, User-Content ", USER_CONTENT_CAPABILITY),
    ).to.equal(true);
    expect(
      declaresCapability("elicitation, User-Content ", ELICITATION_CAPABILITY),
    ).to.equal(true);
  });

  it("reads a header sent more than once (fails if only the first value counts)", () => {
    expect(
      declaresCapability(
        ["elicitation", "user-content"],
        USER_CONTENT_CAPABILITY,
      ),
    ).to.equal(true);
  });

  it("does not take one capability for another (fails if the capability argument is ignored)", () => {
    expect(declaresCapability("elicitation", USER_CONTENT_CAPABILITY)).to.equal(
      false,
    );
    expect(declaresCapability("user-content", ELICITATION_CAPABILITY)).to.equal(
      false,
    );
  });

  it("does not take a longer name for a capability (fails if the match is a substring)", () => {
    expect(
      declaresCapability("user-content-v2", USER_CONTENT_CAPABILITY),
    ).to.equal(false);
  });

  it("declares nothing when the header is missing or empty", () => {
    expect(declaresCapability(undefined, USER_CONTENT_CAPABILITY)).to.equal(
      false,
    );
    expect(declaresCapability("", USER_CONTENT_CAPABILITY)).to.equal(false);
  });
});
