import { afterEach, describe, expect, it } from "vitest";
import {
  groupedOptionsFor,
  groupedRowKey,
} from "../layers/dms-ui/app/entries/composables/table-view/utils/groupedRows";
import { setRegionalPreferencesSource } from "../layers/dms-core/app/utils/regional";
import { tableViewColumn } from "./fixtures/tableViewColumn";

describe("grouped by a day with no time", () => {
  afterEach(() => setRegionalPreferencesSource(() => ({})));

  const columns = [
    tableViewColumn("dueOn", {
      type: {
        id: "date",
        compareModes: [],
        filterComponents: {},
        inputComponent: { options: { dayOnly: true } },
      },
    }),
    tableViewColumn("createdAt", {}, "date"),
  ];
  const MONDAY = "2026-09-28T00:00:00.000Z";
  const headed = (groupByField: string, by: "day" | "week") =>
    groupedRowKey(
      { [groupByField]: MONDAY },
      groupedOptionsFor({ groupByField, by }, groupByField, columns),
      "en-GB",
    );

  it("files it under that day and its week west of UTC (fails when the group reads the reader's zone and the cell does not)", () => {
    setRegionalPreferencesSource(() => ({ timeZone: "America/New_York" }));
    expect(headed("dueOn", "day")).toBe("2026-09-28");
    expect(headed("dueOn", "week")).toBe("2026-09-28");
    expect(headed("createdAt", "day")).toBe("2026-09-27");
    expect(headed("createdAt", "week")).toBe("2026-09-21");
  });

  it("does so once picked in the options menu (fails when only the configured column is read)", () => {
    setRegionalPreferencesSource(() => ({ timeZone: "America/New_York" }));
    const picked = groupedOptionsFor(
      { groupByField: "createdAt", by: "day" },
      "dueOn",
      columns,
    );
    expect(groupedRowKey({ dueOn: MONDAY }, picked, "en-GB")).toBe(
      "2026-09-28",
    );
  });
});
