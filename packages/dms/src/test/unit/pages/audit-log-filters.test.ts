import { expect } from "chai";
import { httpRejectionOf } from "../../helpers/http-rejection";
import {
  auditLogFiltersOf,
  NO_EVENTS,
} from "../../../pages/settings/workspace";

const HTTP_BAD_REQUEST = 400;

function filtersOf(params: Record<string, string>) {
  return auditLogFiltersOf(new URLSearchParams(params));
}

describe("[unit] audit log filters", () => {
  it("filters a text column with the contains mode a string column defaults to", () => {
    expect(filtersOf({ filter_recordId: "contains:AbC" })).to.deep.equal({
      recordId: { mode: "contains", value: "AbC" },
    });
  });

  it("filters a text column with is, is_not and not_contains", () => {
    expect(
      filtersOf({
        filter_table: "is:orders",
        filter_recordId: "is_not:r-1",
        filter_actorId: "not_contains:bot",
      }),
    ).to.deep.equal({
      table: { mode: "is", value: "orders" },
      recordId: { mode: "is_not", value: "r-1" },
      actorId: { mode: "not_contains", value: "bot" },
    });
  });

  it("filters by the member's name, the action and whether a member or their agent wrote", () => {
    expect(
      filtersOf({
        filter_actor: "contains:ada",
        filter_action: "is:archive",
        filter_actorKind: "is_not:agent",
      }),
    ).to.deep.equal({
      actorName: { mode: "contains", value: "ada" },
      action: { mode: "is", value: "archive" },
      actorKind: { mode: "is_not", value: "agent" },
    });
  });

  it("reads the is mode a date column defaults to as the whole UTC day", () => {
    expect(filtersOf({ filter_at: "is:2026-11-30" })).to.deep.equal({
      from: new Date("2026-11-30T00:00:00.000Z"),
      to: new Date("2026-12-01T00:00:00.000Z"),
    });
  });

  it("includes the end day of is_between", () => {
    expect(
      filtersOf({ filter_at: "is_between:2026-11-01,2026-11-30" }),
    ).to.deep.equal({
      from: new Date("2026-11-01T00:00:00.000Z"),
      to: new Date("2026-12-01T00:00:00.000Z"),
    });
  });

  it("starts greater_than a day at the next day and ends less_than a day before it", () => {
    expect(filtersOf({ filter_at: "greater_than:2026-11-30" })).to.deep.equal({
      from: new Date("2026-12-01T00:00:00.000Z"),
    });
    expect(filtersOf({ filter_at: "less_than:2026-11-30" })).to.deep.equal({
      to: new Date("2026-11-30T00:00:00.000Z"),
    });
  });

  it("bounds greater_than and less_than an instant at that instant, excluded", () => {
    expect(
      filtersOf({ filter_at: "greater_than:2026-11-30T10:00:00.000Z" }),
    ).to.deep.equal({ from: new Date("2026-11-30T10:00:00.001Z") });
    expect(
      filtersOf({ filter_at: "less_than:2026-11-30T10:00:00.000Z" }),
    ).to.deep.equal({ to: new Date("2026-11-30T10:00:00.000Z") });
  });

  it("matches no event for is_empty and every event for is_not_empty", () => {
    expect(filtersOf({ filter_table: "is_empty:" })).to.equal(NO_EVENTS);
    expect(filtersOf({ filter_at: "is_empty:" })).to.equal(NO_EVENTS);
    expect(filtersOf({ filter_table: "is_not_empty:" })).to.deep.equal({});
    expect(filtersOf({ filter_action: "is_empty:" })).to.equal(NO_EVENTS);
  });

  it("refuses a mode the column does not offer, or a date it cannot read", async () => {
    const refusedParams: Record<string, string>[] = [
      { filter_table: "greater_than:a" },
      { filter_at: "contains:2026" },
      { filter_at: "is:yesterday" },
      { filter_at: "is_between:2026-11-01" },
      { filter_recordId: "no-mode" },
      { filter_action: "contains:arch" },
      { filter_action: "is:renamed" },
      { filter_actorKind: "is:robot" },
    ];
    for (const params of refusedParams) {
      const refusal = await httpRejectionOf(
        Promise.resolve().then(() => filtersOf(params)),
      );
      expect(refusal.getStatus(), JSON.stringify(params)).to.equal(
        HTTP_BAD_REQUEST,
      );
    }
  });
});
