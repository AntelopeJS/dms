import { expect } from "chai";
import { logCronFailure, setCronsStopping } from "../../../crons";
import { captureErrors, type CapturedMessages } from "../../helpers/logging";

describe("[unit] cron failures", () => {
  let errors: CapturedMessages;

  beforeEach(() => {
    errors = captureErrors();
  });

  afterEach(() => {
    errors.restore();
    setCronsStopping(false);
  });

  it("logs why a cron failed, but not what a stop cut", () => {
    logCronFailure("running", new Error("database closed"));
    setCronsStopping(true);
    logCronFailure("stopping", new Error("database closed"));
    setCronsStopping(false);
    logCronFailure("restarted", new Error("database closed"));

    expect(errors.messages).to.deep.equal(["running", "restarted"]);
  });
});
