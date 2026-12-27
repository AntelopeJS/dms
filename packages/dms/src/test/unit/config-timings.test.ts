import { MILLISECONDS_PER_MINUTE } from "@antelopejs/interface-dms/utils/internal/time";
import { expect } from "chai";
import {
  getConfig,
  getProvisioningLeaseConfig,
  getUserErasureConfig,
} from "../../config";

describe("[unit] timings of the configuration", () => {
  let config: ReturnType<typeof getConfig>;
  let initial: ReturnType<typeof getConfig>;

  beforeEach(() => {
    config = getConfig();
    initial = { ...config };
  });

  afterEach(() => {
    config.provisioningLease = initial.provisioningLease;
    config.userErasure = initial.userErasure;
  });

  it("keep their default where the project gives undefined, as an unset variable does (fails when undefined wins: a poll with no delay)", () => {
    config.provisioningLease = { pollEveryMs: undefined, renewEveryMs: 7 };
    config.userErasure = { pollEveryMs: undefined, holdMs: 7 };

    expect(getProvisioningLeaseConfig()).to.include({
      pollEveryMs: 5000,
      renewEveryMs: 7,
    });
    expect(getUserErasureConfig()).to.include({
      pollEveryMs: MILLISECONDS_PER_MINUTE,
      holdMs: 7,
    });
  });
});
