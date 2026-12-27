import { computed, ref, watch } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTableReorder } from "../layers/dms-ui/app/entries/composables/table-view/useTableReorder";
import { moveRow } from "../layers/dms-ui/app/entries/composables/table-view/utils/reorder";
import { fetchClient } from "./fixtures/fetchClient";
import { fetchClientMock } from "./fixtures/unusedApi";
import type { TableViewListResponse } from "../layers/dms-ui/app/composables/table-view/types";
import { defined } from "./helpers/defined";

type Api = Parameters<typeof useTableReorder>[0]["api"];

beforeEach(() => {
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("watch", watch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const ranked = (positions: number[]) =>
  positions.map((position, index) => ({ _id: `r${index}`, position }));

const reorderOf = (api: Api, narrowed = false) => {
  const data = ref<TableViewListResponse<
    ReturnType<typeof ranked>[number]
  > | null>({ results: ranked([5, 5, 5]), total: 9, offset: 3, limit: 3 });
  const refresh = vi.fn();
  const onError = vi.fn();
  const { reorderState } = useTableReorder({
    reorder: { field: "position" },
    data,
    rowIdKey: "_id",
    location: "/api/features",
    listQuery: () => ({ filter_project: "is:p" }),
    api,
    canEdit: computed(() => true),
    isNarrowed: computed(() => narrowed),
    isOrderedDisplay: computed(() => true),
    refresh,
    onError,
  });
  return { reorderState, data, refresh, onError };
};

describe("rows ordered by hand", () => {
  it("moves a row", () => {
    expect(moveRow(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
  });

  it.each([
    { place: "first", from: 2, to: 0, _before: "r0" },
    { place: "between two rows", from: 0, to: 1, _after: "r1", _before: "r2" },
    { place: "last", from: 0, to: 2, _after: "r2" },
  ])(
    "names the neighbours of a row dropped $place and the rows listed to the edit route, and shows the positions it answers (fails when the page numbers its rows alone)",
    async ({ from, to, _after, _before }) => {
      const api = fetchClient(async () => ({
        positions: [
          { id: "r1", value: 8 },
          { id: `r${from}`, value: 7 },
        ],
      }));
      const { reorderState, data } = reorderOf(api);
      expect(reorderState.value?.enabled).toBe(true);
      defined(reorderState.value).move(from, to);
      const shown = moveRow(["r0", "r1", "r2"], from, to);
      expect(data.value?.results.map((row) => row._id)).toEqual(shown);
      await vi.waitFor(() =>
        expect(data.value?.results).toEqual(
          shown.map((_id) => ({
            _id,
            position: { r1: 8, [`r${from}`]: 7 }[_id] ?? 5,
          })),
        ),
      );
      expect(api).toHaveBeenCalledTimes(1);
      expect(api).toHaveBeenCalledWith("/api/features/edit", {
        method: "PUT",
        query: {
          filter_project: "is:p",
          sortKey: "position",
          id: `r${from}`,
          _after,
          _before,
        },
        body: { position: { "0": 4, "1": 5, "2": 6 }[to] },
      });
    },
  );

  it("sends the position the page alone gives, for an edit route that stores it as it is", async () => {
    const api = fetchClient(async () => ({}));
    const { reorderState, data } = reorderOf(api);
    defined(data.value).results = ranked([1, 2, 4]);
    defined(reorderState.value).move(0, 1);
    await vi.waitFor(() =>
      expect(api.mock.calls).toEqual([
        [
          "/api/features/edit",
          expect.objectContaining({ body: { position: 3 } }),
        ],
      ]),
    );
    expect(data.value?.results.map((row) => row.position)).toEqual([2, 3, 4]);
  });

  it("lists the rows again when the save fails, and is off while narrowed", async () => {
    const api = fetchClient(async () => {
      throw new Error("denied");
    });
    const { reorderState, refresh, onError } = reorderOf(api);
    defined(reorderState.value).move(0, 1);
    await vi.waitFor(() => {
      expect(onError).toHaveBeenCalled();
      expect(refresh).toHaveBeenCalled();
    });
    expect(reorderOf(api, true).reorderState.value?.enabled).toBe(false);
  });

  it("draws no handle for a caller who may not edit, whose tooltip would say to clear the filters", () => {
    const { reorderState } = useTableReorder({
      reorder: { field: "position" },
      data: ref(null),
      rowIdKey: "_id",
      location: "/api/features",
      listQuery: () => ({ filter_project: "is:p" }),
      api: fetchClientMock(),
      canEdit: computed(() => false),
      isNarrowed: computed(() => false),
      isOrderedDisplay: computed(() => true),
      refresh: vi.fn(),
      onError: vi.fn(),
    });
    expect(reorderState.value).toBe(undefined);
  });
});
