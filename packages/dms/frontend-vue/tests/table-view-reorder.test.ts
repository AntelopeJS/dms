import { computed, ref, watch } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTableReorder } from "../layers/dms-ui/app/entries/composables/table-view/useTableReorder";
import {
  moveRow,
  reorderEdits,
} from "../layers/dms-ui/app/entries/composables/table-view/utils/reorder";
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

const reorderOf = (
  api: Api,
  narrowed = false,
  data = ref<TableViewListResponse<ReturnType<typeof ranked>[number]> | null>({
    results: ranked([1, 2, 3]),
    total: 3,
    offset: 0,
    limit: 10,
  }),
) => {
  const refresh = vi.fn();
  const onError = vi.fn();
  const { reorderState } = useTableReorder({
    reorder: { field: "position" },
    data,
    rowIdKey: "_id",
    location: "/api/features",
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

  it("saves the moved row alone when its neighbours leave room", () => {
    const moved = moveRow(ranked([1, 2, 3, 4]), 3, 1);
    expect(reorderEdits(moved, 1, "position", "_id")).toEqual([
      { id: "r3", value: 1.5 },
    ]);
    const last = moveRow(ranked([1, 2, 3]), 0, 2);
    expect(reorderEdits(last, 2, "position", "_id")).toEqual([
      { id: "r0", value: 4 },
    ]);
  });

  it("renumbers only the rows whose position changed when there is no room", () => {
    const moved = moveRow(ranked([5, 5, 6, 7]), 3, 1);
    expect(reorderEdits(moved, 1, "position", "_id")).toEqual([
      { id: "r3", value: 6 },
      { id: "r1", value: 7 },
      { id: "r2", value: 8 },
    ]);
  });

  it("moves the row at once and saves its new position by a partial edit", async () => {
    const api = fetchClient(async () => ({}));
    const { reorderState, data } = reorderOf(api);
    expect(reorderState.value?.enabled).toBe(true);
    defined(reorderState.value).move(2, 0);
    await vi.waitFor(() => expect(api).toHaveBeenCalledTimes(1));
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(data.value?.results.map((row) => row._id)).toEqual([
      "r2",
      "r0",
      "r1",
    ]);
    expect(data.value?.results[0]?.position).toBe(0);
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith("/api/features/edit", {
      method: "PUT",
      query: { id: "r2" },
      body: { position: 0 },
    });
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

describe("rows ordered by hand over several pages", () => {
  it.each([
    { place: "last on page 1", offset: 0, from: 0, to: 2 },
    { place: "first on page 2", offset: 3, from: 2, to: 0 },
  ])(
    "keeps a row dropped $place on its page (fails when it takes a step past its only neighbour)",
    async ({ offset, from, to }) => {
      const stored = ranked([1, 2, 2.75, 3, 3.25, 4]);
      const list = () => ({
        results: stored
          .map((row) => ({ ...row }))
          .sort((a, b) => a.position - b.position)
          .slice(offset, offset + 3),
        total: stored.length,
        offset,
        limit: 3,
      });
      const api = fetchClient(
        async (
          _url: string,
          {
            query,
            body,
          }: { query: { id: string }; body: { position: number } },
        ) => {
          defined(stored.find(({ _id }) => _id === query.id)).position =
            body.position;
          return {};
        },
      );
      const { reorderState, data } = reorderOf(api, false, ref(list()));
      defined(reorderState.value).move(from, to);
      await vi.waitFor(() => expect(api).toHaveBeenCalled());
      const idsOf = (rows: { _id: string }[]) => rows.map(({ _id }) => _id);
      expect(idsOf(list().results)).toEqual(idsOf(defined(data.value).results));
    },
  );
});
