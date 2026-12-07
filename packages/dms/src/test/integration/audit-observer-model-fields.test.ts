import { expect } from "chai";
import { z } from "zod";
import {
  OBSERVED_LOCALIZED_NOTES_TABLE,
  OBSERVED_LOCALIZED_ROUTE,
} from "../attachment-host/observed-notes";
import { waitForAuditEvents } from "../helpers/audit-events";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";

const HTTP_OK = 200;
const Created = z.object({ id: z.string() });

describe("[integration] a model write to a table that did not opt in to values", () => {
  it("names the localized field it set, not _internal (fails if changedFields holds _internal)", async () => {
    await resetDatabase();
    const registered = await registerUser({ owner: true, name: "Owner" });
    const owner = authorizedClient(registered.accessToken);

    const created = await owner.post(OBSERVED_LOCALIZED_ROUTE, {
      title: { en: "Hello" },
    });
    const { id } = Created.parse(created.data);
    await waitForAuditEvents(OBSERVED_LOCALIZED_NOTES_TABLE, id, 1);

    const response = await owner.put(`${OBSERVED_LOCALIZED_ROUTE}/${id}`, {
      title: { en: "Hi" },
    });
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const [insert, update] = await waitForAuditEvents(
      OBSERVED_LOCALIZED_NOTES_TABLE,
      id,
      2,
    );
    expect(insert.changedFields).to.deep.equal(["title"]);
    expect(update.changedFields).to.deep.equal(["title"]);
  });
});
