// @vitest-environment jsdom
/**
 * The read that follows an inline save, next to the reads a colleague's
 * change makes the table do.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settleTable } from "./helpers/table-view-runtime";
import {
  publishTableEvent,
  startTableRealtime,
  stopTableRealtime,
} from "./helpers/table-runtime";
import { CONTENT_LANGUAGE_HEADER } from "../layers/dms-core/app/composables/auth/useAuthFetch";
import { defined } from "./helpers/defined";
import {
  backend,
  mount,
  openCell,
  press,
  textOf,
  type,
  useInlineEditTable,
} from "./helpers/inline-edit-table";

useInlineEditTable();

describe("a save's read that answers after a colleague's change", () => {
  beforeEach(() =>
    vi.stubGlobal("CONTENT_LANGUAGE_HEADER", CONTENT_LANGUAGE_HEADER),
  );
  afterEach(() => stopTableRealtime());

  const release = async (order: number[]) => {
    const held = defined(backend.heldReads);
    for (const index of order) {
      defined(held[index])();
      await settleTable();
    }
  };

  const saveThenHoldRead = async () => {
    await startTableRealtime();
    const host = await mount();
    backend.heldReads = [];
    const price = await openCell(host, "p1", "price");
    await type(price, "150");
    await press(price, "Enter");
    await vi.waitFor(() => expect(backend.heldReads).toHaveLength(1));
    backend.rows = backend.rows.map((row) =>
      row._id === "p1" ? { ...row, price: 200 } : row,
    );
    return host;
  };
  const publish = async (event: string, ids: string[]) => {
    await publishTableEvent("tableview:row:/api/products", false, {
      type: event,
      payload: { ids },
      ts: 1,
    });
    await settleTable();
  };

  it("keeps the newer value read for one row (fails when the older read lands over it)", async () => {
    const host = await saveThenHoldRead();
    await publish("updated", ["p1"]);
    await vi.waitFor(() => expect(backend.heldReads).toHaveLength(2));
    await release([1, 0]);
    expect(textOf(host, "p1", "price")).toContain("200");
  });

  it("keeps the newer value of a list read again (fails when only row reads are ordered)", async () => {
    const host = await saveThenHoldRead();
    await publish("created", ["p4"]);
    await release([0]);
    expect(textOf(host, "p1", "price")).toContain("200");
  });
});
