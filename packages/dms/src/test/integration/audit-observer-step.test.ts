import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { expect } from "chai";
import { z } from "zod";
import {
  OBSERVED_NOTES_ROUTE,
  OBSERVED_NOTES_TABLE,
} from "../attachment-host/observed-notes";
import { waitForAuditEvents } from "../helpers/audit-events";
import { resetDatabase } from "../helpers/db";
import { createClient } from "../helpers/http";

const HTTP_OK = 200;
const StepEvent = z.object({ source: z.unknown() });

describe("[integration] the audit source inside a dms-automation step with no wrapper", () => {
  before(resetDatabase);

  it("names the procedure in currentAuditSource and records a business event with it", async () => {
    const response = await createClient().post(
      `${OBSERVED_NOTES_ROUTE}/automation-step-event`,
      {
        procedureId: "nightly-digest",
        procedureName: "Nightly digest",
        runId: "nightly-digest-run-2",
      },
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    expect(
      StepEvent.parse(response.data).source,
      "currentAuditSource blind to the step",
    ).to.deep.equal({
      tenantId: DEFAULT_TENANT_ID,
      actor: { kind: "system", id: "nightly-digest", name: "Nightly digest" },
      origin: { surface: "automation", runId: "nightly-digest-run-2" },
    });

    const [event] = await waitForAuditEvents(
      OBSERVED_NOTES_TABLE,
      "step-event",
      1,
    );
    expect(event.action).to.equal("action");
    expect(
      event.actor.id,
      "a business event not attributed to the step",
    ).to.equal("nightly-digest");
    expect(
      event.actor.name,
      "a business event naming the step by id only",
    ).to.equal("Nightly digest");
    expect(event.origin).to.deep.equal({
      surface: "automation",
      runId: "nightly-digest-run-2",
    });
  });
});
