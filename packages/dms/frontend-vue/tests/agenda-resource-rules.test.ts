import { describe, expect, it } from "vitest";
import {
  hiddenAmong,
  pickedAmong,
  togglePickedResource,
} from "../layers/dms-ui/app/build/composables/agenda/agendaResources";

const ROOMS = ["a", "b", "c", "d"].map((id) => ({ id, label: id }));

describe("the pick rules for an id the sidebar never lists", () => {
  it("ignores a click on an id that is no resource: fails on a pick that adds an unlisted id", () => {
    expect(togglePickedResource(["a", "b"], ROOMS, 2, "ghost")).toEqual([
      "a",
      "b",
    ]);
    expect(togglePickedResource([], ROOMS, 1, "ghost")).toEqual(["a"]);
  });

  it("drops picked ids that are no resource any more and falls back on the first ones when none is left: fails on a stale id that leaves no column", () => {
    expect(pickedAmong(ROOMS, ["gone", "c"], 2)).toEqual(["c"]);
    expect(pickedAmong(ROOMS, ["gone"], 2)).toEqual(["a", "b"]);
  });

  it("keeps the newest picked when the limit shrinks: fails on a limit that keeps the oldest", () => {
    expect(pickedAmong(ROOMS, ["a", "b", "c"], 2)).toEqual(["b", "c"]);
  });

  it("forgets hidden ids that are no resource, and hides none when they would hide every one: fails on a stale id or a full set that empties the view", () => {
    expect(hiddenAmong(ROOMS.slice(0, 2), new Set(["a", "ghost"]))).toEqual(
      new Set(["a"]),
    );
    expect(hiddenAmong(ROOMS.slice(0, 2), new Set(["a", "b"]))).toEqual(
      new Set(),
    );
  });
});
