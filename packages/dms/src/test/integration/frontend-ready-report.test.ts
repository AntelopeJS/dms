import { expect } from "chai";
import { getFrontendConfig } from "../../config";
import { AddFrontendModule } from "../../implementations/dms/page";
import { getFrontendAcknowledgement } from "../../store/frontend";
import { createClient } from "../helpers/http";
import { captureWarnings } from "../helpers/logging";

const HTTP_UNAUTHORIZED = 401;
const LAYER = "ready-report-layer";
const DRIFTING_LAYER = "ready-report-drifting-layer";
const TWO_LINES = "1.0.0\n[ERROR] a second line";

describe("[integration] the report of a frontend server that is ready", () => {
  const secret = String(getFrontendConfig().bootstrapSecret);

  const report = (
    version: string,
    moduleVersion: string,
    credential?: string,
  ) =>
    createClient().post<unknown>(
      "/dms/frontend/ready",
      {
        version,
        modules: [
          {
            name: moduleVersion === TWO_LINES ? DRIFTING_LAYER : LAYER,
            version: moduleVersion,
          },
        ],
      },
      { headers: credential ? { "x-dms-bootstrap": credential } : {} },
    );

  const withoutSecret = async (run: () => Promise<void>): Promise<void> => {
    getFrontendConfig().bootstrapSecret = undefined;
    try {
      await run();
    } finally {
      getFrontendConfig().bootstrapSecret = secret;
    }
  };

  before(() => {
    for (const name of [LAYER, DRIFTING_LAYER]) {
      AddFrontendModule({
        name,
        sourcePath: `${process.cwd()}/frontend-vue`,
        renderer: { name: "ready-report-renderer", version: "1.0.0" },
        priority: 0,
      });
    }
  });

  it("sets the running dms-frontend when it carries the instance's credential", async () => {
    expect((await report("7.1.0", "0.0.1", secret)).status).to.be.below(300);
    expect(getFrontendAcknowledgement()?.version).to.equal("7.1.0");
  });

  it("leaves the running dms-frontend as it is without a credential, on an instance that configures none (fails if any caller of the route sets it)", async () => {
    await report("7.1.0", "0.0.1", secret);
    await withoutSecret(async () => {
      expect((await report("9.9.9", "0.0.1")).status).to.be.below(300);
      expect((await report("9.9.9", "0.0.1", "wrong")).status).to.be.below(300);
    });
    expect(getFrontendAcknowledgement()?.version).to.equal("7.1.0");
  });

  it("is refused without the credential the instance configures", async () => {
    expect((await report("9.9.9", "0.0.1")).status).to.equal(HTTP_UNAUTHORIZED);
  });

  it("logs which module is at another version, with no text of a caller without a credential and no line break of any caller (fails if the reported version is written as received)", async () => {
    const warnings = captureWarnings();
    try {
      await withoutSecret(async () => {
        await report("1.0.0", TWO_LINES);
        await report("1.0.0", TWO_LINES);
      });
      expect(warnings.messages).to.have.length(1);
      expect(warnings.messages[0]).to.include(DRIFTING_LAYER);
      expect(warnings.messages[0]).to.not.include("a second line");
      await report("1.0.0", TWO_LINES, secret);
    } finally {
      warnings.restore();
    }
    expect(warnings.messages).to.have.length(2);
    expect(warnings.messages.join("")).to.not.match(/[\r\n]/);
  });
});
