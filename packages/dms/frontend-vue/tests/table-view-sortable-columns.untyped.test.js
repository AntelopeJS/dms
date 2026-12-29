import { describe, expect, it } from "vitest";
import { sanitizeSorting } from "../layers/dms-ui/app/entries/composables/table-view/utils/sortableColumns";

const sortable = new Set(["due_date"]);

describe("sanitizeSorting", () => {
  it("survives malformed preferences", () => {
    expect(sanitizeSorting(undefined, sortable)).toEqual([]);
    expect(sanitizeSorting(null, sortable)).toEqual([]);
    expect(sanitizeSorting("due_date", sortable)).toEqual([]);
    expect(sanitizeSorting([{ id: 3 }], sortable)).toEqual([]);
  });
});
