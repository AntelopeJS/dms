import { describe, expect, it } from "vitest";
import { buildTableDataKey } from "../layers/dms-ui/app/entries/composables/table-view/utils/tableQuery";

const baseRequest = {
  componentId: "runs",
  pageId: "automation.runs",
  query: { offset: 0, limit: 10 },
  archiveQuery: {},
  isSelfManaged: false,
};

describe("TableView async-data key", () => {
  it("refetches when a client preference changes the hydrated SSR query", () => {
    const serverKey = buildTableDataKey(baseRequest);
    const clientKey = buildTableDataKey({
      ...baseRequest,
      query: { ...baseRequest.query, filter_status: "is:failed" },
    });

    expect(clientKey).not.toBe(serverKey);
  });

  it("reuses hydration when the client and server requests match", () => {
    const serverKey = buildTableDataKey(baseRequest);
    const clientKey = buildTableDataKey({ ...baseRequest });

    expect(clientKey).toBe(serverKey);
  });
});
