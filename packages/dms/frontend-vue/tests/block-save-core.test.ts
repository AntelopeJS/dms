import { describe, expect, it } from "vitest";
import {
  cell,
  changesIn,
  deferred,
  flush,
  harness,
  type Reply,
} from "./helpers/block-save-harness";
import { defined } from "./helpers/defined";

describe("recording a change", () => {
  it("merges the changes of one key keeping the earlier previous, and drops an edit put back as it was (fails when the later change replaces the earlier or a put-back change stays staged)", async () => {
    const { core, sent } = harness("staged");
    await core.record(cell("a", 5, 1));
    await core.record(cell("a", 7, 5));
    expect(core.editOf("a")).toEqual({
      key: "a",
      change: cell("a", 7, 1),
      status: "staged",
    });
    await core.record(cell("a", 1, 7));
    expect(core.editOf("a")).toBeUndefined();
    expect(core.hasUnsaved.value).toBe(false);
    expect(sent).toEqual([]);
  });

  it("keeps the edits in the order they were made (fails when a merged edit moves to the end)", async () => {
    const { core } = harness("staged");
    await core.record(cell("a", 5, 1), cell("b", 6, 1));
    await core.record(cell("a", 9, 5));
    expect(core.edits.value.map((edit) => edit.key)).toEqual(["a", "b"]);
  });

  it("replaces an edit on each transition instead of changing it in place (fails when a held edit starts reading saving)", async () => {
    const { core, answer } = harness("staged");
    await core.record(cell("a", 5, 1));
    const held = core.editOf("a");
    const saving = core.saveAll();
    expect(core.editOf("a")?.status).toBe("saving");
    expect(held?.status).toBe("staged");
    await answer({});
    await saving;
    expect(held?.status).toBe("staged");
  });

  it("keeps a refused change drawn where the user put it, in immediate and in staged mode (fails when a refused change is dropped in either mode)", async () => {
    for (const mode of ["immediate", "staged"] as const) {
      const { core, answer } = harness(mode);
      const recorded = core.record(cell("a", 5, 1));
      const done = mode === "staged" ? core.saveAll() : recorded;
      await answer({ errors: [{ index: 0, message: "Too many" }] });
      await done;
      expect(core.editOf("a")).toEqual({
        key: "a",
        change: cell("a", 5, 1),
        status: "refused",
        message: "Too many",
        retryable: true,
      });
      expect(core.hasUnsaved.value).toBe(true);
    }
  });

  it("queues a change made while its key writes, merged with the one queued before, and clears it when they cancel out (fails when the second replaces the first, or a null merge keeps a queued change)", async () => {
    const { core, answer } = harness();
    const first = core.record(cell("a", 5, 1));
    await core.record(cell("a", 8, 5));
    expect(core.editOf("a")).toEqual({
      key: "a",
      change: cell("a", 5, 1),
      status: "saving",
      forced: false,
      queued: cell("a", 8, 5),
    });
    await core.record(cell("a", 9, 8));
    expect(core.editOf("a")).toMatchObject({
      status: "saving",
      queued: cell("a", 9, 5),
    });
    expect(core.hasUnsaved.value).toBe(true);
    await core.record(cell("a", 5, 9));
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

  it("lets a change join a conflict and stay one until Overwrite or Discard, even when it puts the value back (fails when it becomes staged, is sent, or a null merge drops the conflict)", async () => {
    const { core, answer, pending } = harness();
    const first = core.record(cell("a", 5, 1));
    await answer({
      conflicts: [{ index: 0, current: 3, message: "Changed by Ann" }],
    });
    await first;
    await core.record(cell("a", 6, 5));
    expect(core.editOf("a")).toEqual({
      key: "a",
      change: cell("a", 6, 1),
      status: "conflict",
      message: "Changed by Ann",
      current: 3,
      forced: false,
    });
    await core.record(cell("a", 1, 6));
    expect(core.editOf("a")).toMatchObject({
      status: "conflict",
      change: cell("a", 1, 6),
    });
    expect(pending).toHaveLength(0);
  });
});

describe("immediate and staged mode", () => {
  it("sends the staged edits of the keys just recorded in one request (fails when each change goes in its own request)", async () => {
    const { core, pending, answer } = harness();
    const done = core.record(cell("a", 5, 1), cell("b", 6, 2));
    expect(pending).toHaveLength(1);
    expect(changesIn(pending[0]?.request)).toEqual([
      cell("a", 5, 1),
      cell("b", 6, 2),
    ]);
    await answer({});
    expect(await done).toBe(true);
  });

  it("sends nothing in staged mode until saveAll, then every edit in one request (fails when record posts in staged mode)", async () => {
    const { core, pending, answer } = harness("staged");
    await core.record(cell("a", 5, 1), cell("b", 6, 2));
    expect(pending).toHaveLength(0);
    const done = core.saveAll();
    expect(changesIn(pending[0]?.request)).toEqual([
      cell("a", 5, 1),
      cell("b", 6, 2),
    ]);
    await answer({});
    expect(await done).toBe(true);
    expect(core.count.value).toBe(0);
  });

  it("makes a key whose Undo is running wait for it while the other keys go at once (fails when the whole record waits, or the key writes over the Undo)", async () => {
    const { core, pending, answer, drain } = harness();
    const undone = core.undo([cell("a", 1, 5)]);
    const recorded = core.record(cell("a", 5, 1), cell("b", 6, 2));
    expect(pending.map((one) => changesIn(one.request))).toEqual([
      [cell("a", 1, 5)],
      [cell("b", 6, 2)],
    ]);
    await answer({});
    expect(pending.map((one) => changesIn(one.request))).toEqual([
      [cell("b", 6, 2)],
      [cell("a", 5, 1)],
    ]);
    await drain();
    await Promise.all([undone, recorded]);
  });
});

describe("one write per key", () => {
  it("starts the change queued behind a write before an Undo waiting on the key can go (fails when the Undo slips between the two writes)", async () => {
    const { core, sent, answer, pending, drain } = harness();
    const first = core.record(cell("a", 5, 1));
    await core.record(cell("a", 8, 5));
    const undone = core.undo([cell("a", 1, 5)]);
    expect(pending).toHaveLength(1);
    await answer({});
    expect(pending).toHaveLength(1);
    expect(changesIn(pending[0]?.request)).toEqual([cell("a", 8, 5)]);
    await answer({});
    expect(changesIn(pending[0]?.request)).toEqual([cell("a", 1, 5)]);
    await drain();
    expect(await undone).toBe(true);
    await first;
    expect(sent.map((request) => defined(request.changes[0]).value)).toEqual([
      5, 8, 1,
    ]);
  });

  it("holds the key through the question of the route (fails when an Undo posts while the dialog is open)", async () => {
    const dialog = deferred<boolean>();
    const { core, pending, answer, drain } = harness("immediate", {
      confirm: () => dialog.promise,
    });
    const first = core.record(cell("a", 5, 1));
    await answer({ confirm: { title: "Sure?" } });
    const undone = core.undo([cell("a", 1, 5)]);
    await flush();
    expect(pending).toHaveLength(0);
    dialog.resolve(true);
    await flush();
    expect(pending).toHaveLength(1);
    expect(pending[0]?.request).toEqual({
      changes: [cell("a", 5, 1)],
      force: true,
    });
    await answer({});
    expect(changesIn(pending[0]?.request)).toEqual([cell("a", 1, 5)]);
    await drain();
    await Promise.all([first, undone]);
  });

  it("serialises two Undos of one key (fails when both post at once)", async () => {
    const { core, pending, answer, drain } = harness();
    const one = core.undo([cell("a", 1, 5)]);
    const two = core.undo([cell("a", 2, 5)]);
    await flush();
    expect(pending).toHaveLength(1);
    await answer({});
    expect(changesIn(pending[0]?.request)).toEqual([cell("a", 2, 5)]);
    await drain();
    await Promise.all([one, two]);
  });
});

describe("sending", () => {
  it("marks each edit saving with its queued change kept and posts only the changes (fails when the request carries force or overwrite, or the queued change is lost)", async () => {
    const { core, pending, answer } = harness("staged");
    await core.record(cell("a", 5, 1));
    const done = core.saveAll();
    await core.record(cell("a", 8, 5));
    expect(core.editOf("a")).toEqual({
      key: "a",
      change: cell("a", 5, 1),
      status: "saving",
      forced: false,
      queued: cell("a", 8, 5),
    });
    expect(pending[0]?.request).toEqual({ changes: [cell("a", 5, 1)] });
    expect(core.isSaving.value).toBe(true);
    expect(core.sendable.value).toEqual([]);
    expect(core.hasUnsaved.value).toBe(true);
    await answer({});
    await done;
  });

  it("refuses every change of a request that failed as a whole, retryable, with the described error (fails when the edits stay saving or the refusal cannot be retried)", async () => {
    const { core, answer, refused } = harness("staged");
    await core.record(cell("a", 5, 1), cell("b", 6, 2));
    const done = core.saveAll();
    await answer(new Error("Network down"));
    expect(await done).toBe(false);
    expect(core.edits.value).toEqual([
      {
        key: "a",
        change: cell("a", 5, 1),
        status: "refused",
        message: "Network down",
        retryable: true,
      },
      {
        key: "b",
        change: cell("b", 6, 2),
        status: "refused",
        message: "Network down",
        retryable: true,
      },
    ]);
    expect(refused).toHaveLength(1);
    expect(refused[0]?.map((edit) => edit.key)).toEqual(["a", "b"]);
  });

  it("reads an answer that names nothing as a write of everything (fails when an empty answer refuses the changes)", async () => {
    const { core, answer, saved } = harness();
    const done = core.record(cell("a", 5, 1));
    await answer({});
    expect(await done).toBe(true);
    expect(core.count.value).toBe(0);
    expect(saved).toEqual([[cell("a", 5, 1)]]);
  });

  it("reads an empty body as a write of everything (fails when a route answering no body leaves the edits saving)", async () => {
    for (const body of [null, undefined]) {
      const answered: Partial<Reply>[] = [];
      const { core } = harness("immediate", {
        send: async () => body,
        onAnswer: (response) => answered.push(response),
      });
      expect(await core.record(cell("a", 5, 1))).toBe(true);
      expect(core.isSaving.value).toBe(false);
      expect(core.count.value).toBe(0);
      expect(answered).toEqual([{}]);
    }
  });
});
