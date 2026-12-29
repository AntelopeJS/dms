import { describe, expect, it } from "vitest";
import { cell, changesIn, harness } from "./helpers/block-save-harness";

describe("saveAll, retry and overwrite", () => {
  it("saveAll sends the staged edits and the refused ones worth retrying, never a conflict, a refusal that cannot succeed or an edit being written (fails when any of those is sent)", async () => {
    const { core, answer, pending, drain } = harness("staged");
    await core.record(
      cell("a", 5, 1),
      cell("b", 6, 2),
      cell("c", 7, 3),
      cell("d", 8, 4),
    );
    const first = core.saveAll();
    await answer({
      errors: [
        { index: 1, message: "Retry me" },
        { index: 2, message: "Never", retryable: false },
      ],
      conflicts: [{ index: 3, current: 0 }],
    });
    await first;
    await core.record(cell("f", 9, 5));
    const second = core.saveAll();
    expect(changesIn(pending[0]?.request)).toEqual([
      cell("b", 6, 2),
      cell("f", 9, 5),
    ]);
    await core.record(cell("g", 1, 0));
    const third = core.saveAll();
    expect(changesIn(pending[1]?.request)).toEqual([cell("g", 1, 0)]);
    await drain();
    await Promise.all([second, third]);
  });

  it("retry sends one refused edit and nothing else (fails when it sends the other refusals or a staged edit)", async () => {
    const { core, answer, pending } = harness("staged");
    await core.record(cell("a", 5, 1), cell("b", 6, 2));
    const first = core.saveAll();
    await answer({
      errors: [
        { index: 0, message: "No" },
        { index: 1, message: "No" },
      ],
    });
    await first;
    await core.record(cell("c", 7, 3));
    const done = core.retry("b");
    expect(pending[0]?.request).toEqual({ changes: [cell("b", 6, 2)] });
    await answer({});
    expect(await done).toBe(true);
    expect(core.editOf("a")?.status).toBe("refused");
    expect(core.editOf("c")?.status).toBe("staged");
  });

  it("retry sends several refused edits in one request, and a second click while it runs sends nothing (fails when Retry posts once per edit, or a double click posts twice)", async () => {
    const { core, answer, pending, sent } = harness("staged");
    await core.record(cell("a", 5, 1), cell("b", 6, 2));
    const first = core.saveAll();
    await answer(new Error("Network down"));
    await first;
    const done = core.retry("a", "b");
    expect(await core.retry("a", "b")).toBe(false);
    expect(pending.map((one) => one.request)).toEqual([
      { changes: [cell("a", 5, 1), cell("b", 6, 2)] },
    ]);
    await answer({ errors: [{ index: 0, message: "No" }] });
    expect(await done).toBe(false);
    expect(sent).toHaveLength(2);
    expect(core.editOf("a")?.status).toBe("refused");
  });

  it("overwrite sends the conflict as the block says it writes over what the route stores, with overwrite and no force (fails when the change is sent as it is, or force is added)", async () => {
    const { core, answer, pending, saved } = harness("immediate", {
      overwrites: (change, current) => ({ ...change, previous: current }),
    });
    const first = core.record(cell("a", 5, 1));
    await answer({ conflicts: [{ index: 0, current: 3 }] });
    await first;
    const done = core.overwrite("a");
    expect(pending[0]?.request).toEqual({
      changes: [cell("a", 5, 3)],
      overwrite: true,
    });
    await answer({});
    expect(await done).toBe(true);
    expect(saved.at(-1)).toEqual([cell("a", 5, 3)]);
    expect(core.editOf("a")).toBeUndefined();
  });

  it("overwrite adds force when the conflict was met under force, and does nothing for an edit that is not a conflict (fails when force is lost, or a staged edit is sent)", async () => {
    const { core, answer, pending, drain } = harness();
    const first = core.record(cell("a", 5, 1));
    await answer({ confirm: { title: "Sure?" } });
    await answer({ conflicts: [{ index: 0, current: 3 }] });
    await first;
    const second = core.overwrite("a");
    expect(pending[0]?.request).toEqual({
      changes: [cell("a", 5, 1)],
      overwrite: true,
      force: true,
    });
    expect(await core.overwrite("missing")).toBe(false);
    await drain();
    await second;
  });
});

describe("discarding", () => {
  it("drops only the queued change of an edit being written (fails when the edit being written is dropped)", async () => {
    const { core, answer } = harness();
    const first = core.record(cell("a", 5, 1));
    await core.record(cell("a", 8, 5));
    core.discard("a");
    expect(core.editOf("a")).toEqual({
      key: "a",
      change: cell("a", 5, 1),
      status: "saving",
      forced: false,
    });
    expect(core.hasUnsaved.value).toBe(false);
    await answer({});
    await first;
  });

  it("drops a conflict and shows what the route stores (fails when showCurrent is not called or gets the wrong change)", async () => {
    const { core, answer, shown } = harness();
    const first = core.record(cell("a", 5, 1));
    await answer({ conflicts: [{ index: 0, current: 3 }] });
    await first;
    core.discard("a");
    expect(core.editOf("a")).toBeUndefined();
    expect(shown).toEqual([[3, cell("a", 5, 1)]]);
  });

  it("drops a staged or refused edit without showing anything, and discardAll discards each (fails when discardAll leaves one or shows a version for a staged edit)", async () => {
    const { core, answer, shown } = harness("staged");
    await core.record(cell("a", 5, 1), cell("b", 6, 2), cell("c", 7, 3));
    const first = core.saveAll();
    await answer({
      errors: [{ index: 0, message: "No" }],
      conflicts: [{ index: 1, current: 9 }],
    });
    await first;
    await core.record(cell("d", 8, 4));
    core.discardAll();
    expect(core.count.value).toBe(0);
    expect(shown).toEqual([[9, cell("b", 6, 2)]]);
  });
});

describe("undo", () => {
  it("posts the changes alone, tells onAnswer what was written and resolves true, without touching the edits (fails when the edits change or the request carries force)", async () => {
    const { core, answer, pending, answered } = harness("staged");
    await core.record(cell("a", 5, 1));
    const before = core.editOf("a");
    const done = core.undo([cell("b", 1, 5), cell("c", 2, 6)]);
    expect(core.isUndoing.value).toBe(true);
    expect(pending[0]?.request).toEqual({
      changes: [cell("b", 1, 5), cell("c", 2, 6)],
    });
    await answer({});
    expect(await done).toBe(true);
    expect(core.isUndoing.value).toBe(false);
    expect(core.editOf("a")).toBe(before);
    expect(answered).toEqual([
      { response: {}, written: [cell("b", 1, 5), cell("c", 2, 6)] },
    ]);
  });

  it("tells onAnswer only the changes no refusal or conflict names, and resolves false (fails when a refused change counts as written)", async () => {
    const { core, answer, answered } = harness();
    const done = core.undo([cell("a", 1, 5), cell("b", 2, 6), cell("c", 3, 7)]);
    await answer({
      errors: [{ index: 0, message: "No" }],
      conflicts: [{ index: 2, current: 4 }],
    });
    expect(await done).toBe(false);
    expect(answered[0]?.written).toEqual([cell("b", 2, 6)]);
  });

  it("asks the question once, posts again with force, and resolves false when asked again under force (fails when it asks twice)", async () => {
    const { core, answer, confirm, pending } = harness();
    const done = core.undo([cell("a", 1, 5)]);
    await answer({ confirm: { title: "Sure?" } });
    expect(pending[0]?.request).toEqual({
      changes: [cell("a", 1, 5)],
      force: true,
    });
    await answer({ confirm: { title: "Sure?" } });
    expect(await done).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("resolves false without answering when the user declines the question (fails when a declined Undo reports an answer)", async () => {
    const { core, answer, answered } = harness("immediate", {
      confirm: async () => false,
    });
    const done = core.undo([cell("a", 1, 5)]);
    await answer({ confirm: { title: "Sure?" } });
    expect(await done).toBe(false);
    expect(answered).toEqual([]);
  });

  it("resolves false when the request is rejected, and frees the key (fails when a rejection throws or the key stays held)", async () => {
    const { core, answer, pending } = harness();
    const done = core.undo([cell("a", 1, 5)]);
    await answer(new Error("Network down"));
    expect(await done).toBe(false);
    expect(core.isUndoing.value).toBe(false);
    const recorded = core.record(cell("a", 5, 1));
    expect(pending).toHaveLength(1);
    await answer({});
    await recorded;
  });

  it("resolves true at once when there is nothing to undo (fails when it posts an empty request)", async () => {
    const { core, sent } = harness();
    expect(await core.undo([])).toBe(true);
    expect(sent).toEqual([]);
  });

  it("serialises chained undos waiting on a held key so two writes never overlap on the same key", async () => {
    const { core, answer, pending } = harness();
    const write = core.record(cell("a", 5, 1));
    expect(pending).toHaveLength(1);
    const firstUndo = core.undo([cell("a", 1, 5)]);
    const secondUndo = core.undo([cell("a", 0, 1)]);
    expect(pending).toHaveLength(1);

    await answer({});
    await write;
    expect(pending).toHaveLength(1);
    expect(changesIn(pending[0]?.request)).toEqual([cell("a", 1, 5)]);

    await answer({});
    expect(await firstUndo).toBe(true);
    expect(pending).toHaveLength(1);
    expect(changesIn(pending[0]?.request)).toEqual([cell("a", 0, 1)]);

    await answer({});
    expect(await secondUndo).toBe(true);
    expect(pending).toHaveLength(0);
  });
});
