import { describe, expect, it } from "vitest";
import type { BlockSaveConfirm } from "../layers/dms-ui/app/types/block-save.generated";
import { cell, harness, type Reply } from "./helpers/block-save-harness";

describe("the question of the route", () => {
  const question: BlockSaveConfirm = { title: "Overbooked", message: "Go on?" };

  it("asks once, then posts the same changes again with force (fails when the second post lacks force or the question is asked twice)", async () => {
    const { core, answer, confirm, pending } = harness();
    const done = core.record(cell("a", 5, 1));
    await answer({ confirm: question });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith(question);
    expect(pending[0]?.request).toEqual({
      changes: [cell("a", 5, 1)],
      force: true,
    });
    expect(core.editOf("a")).toMatchObject({ status: "saving", forced: true });
    await answer({});
    expect(await done).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(core.count.value).toBe(0);
  });

  it("refuses every change with the question's title when it is asked under force already (fails when it asks again)", async () => {
    const { core, answer, confirm, refused } = harness();
    const done = core.record(cell("a", 5, 1));
    await answer({ confirm: question });
    await answer({ confirm: question });
    expect(await done).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(core.editOf("a")).toMatchObject({
      status: "refused",
      message: "Overbooked",
    });
    expect(refused).toHaveLength(1);
  });

  it("keeps overwrite when it posts again with force (fails when the second post drops overwrite)", async () => {
    const { core, answer, pending, drain } = harness();
    const first = core.record(cell("a", 5, 1));
    await answer({ conflicts: [{ index: 0, current: 3 }] });
    await first;
    const second = core.overwrite("a");
    await answer({ confirm: question });
    expect(pending[0]?.request).toEqual({
      changes: [cell("a", 5, 1)],
      overwrite: true,
      force: true,
    });
    await drain();
    await second;
  });

  it("drops the edits when it is declined in immediate mode, and writes the queued change on its own as afterDeclined reads it against what the route stores (fails when the declined change stays, or the queued change goes with the declined value as its previous)", async () => {
    const { core, answer, pending, declined, drain } = harness("immediate", {
      confirm: async () => false,
      afterDeclined: (queued, withdrawn) => ({
        ...queued,
        previous: withdrawn.previous,
      }),
    });
    const done = core.record(cell("a", 5, 1));
    await core.record(cell("a", 8, 5));
    await answer({ confirm: question });
    expect(await done).toBe(false);
    expect(declined.count).toBe(1);
    expect(pending[0]?.request).toEqual({ changes: [cell("a", 8, 1)] });
    expect(core.editOf("a")).toMatchObject({
      status: "saving",
      change: cell("a", 8, 1),
    });
    await drain();
  });

  it("drops the queued change with the declined one when the block gives no afterDeclined, or it answers null (fails when a change made on top of a declined one is sent as it is)", async () => {
    for (const afterDeclined of [undefined, () => null]) {
      const { core, answer, pending } = harness("immediate", {
        confirm: async () => false,
        afterDeclined,
      });
      const done = core.record(cell("a", 5, 1));
      await core.record(cell("a", 8, 5));
      await answer({ confirm: question });
      expect(await done).toBe(false);
      expect(pending).toHaveLength(0);
      expect(core.count.value).toBe(0);
    }
  });

  it("puts the edits back staged with the queued change merged in when it is declined in staged mode (fails when the edit is dropped or the queued change is lost)", async () => {
    const { core, answer, pending, declined } = harness("staged", {
      confirm: async () => false,
    });
    await core.record(cell("a", 5, 1));
    const done = core.saveAll();
    await core.record(cell("a", 8, 5));
    await answer({ confirm: question });
    expect(await done).toBe(false);
    expect(declined.count).toBe(1);
    expect(pending).toHaveLength(0);
    expect(core.editOf("a")).toEqual({
      key: "a",
      change: cell("a", 8, 1),
      status: "staged",
    });
  });
});

describe("settling an answer by index: what goes", () => {
  it("drops a change whose target is gone with its queued change, and tells onGone (fails when the queued change is sent or the edit stays)", async () => {
    const { core, answer, pending, gone, refused } = harness();
    const done = core.record(cell("a", 5, 1), cell("b", 6, 2));
    await core.record(cell("a", 8, 5));
    await answer({
      errors: [{ index: 0, message: "Gone", code: "notFound" }],
    });
    await done;
    expect(core.editOf("a")).toBeUndefined();
    expect(core.count.value).toBe(0);
    expect(pending).toHaveLength(0);
    expect(gone).toHaveLength(1);
    expect(gone[0]?.map((edit) => edit.key)).toEqual(["a"]);
    expect(refused).toEqual([]);
  });

  it("writes the rest, and sends the queued change behind a written one as the answer addresses it (fails when the queued change is lost, or sent as it was)", async () => {
    const { core, answer, pending, drain } = harness("immediate", {
      readdress: (queued, _written, response) => ({
        ...queued,
        id: response.rows?.[0] ?? queued.id,
      }),
    });
    const first = core.record(cell("tmp", 5, 1));
    await core.record(cell("tmp", 8, 5));
    await answer({ rows: ["real"] });
    await first;
    expect(core.editOf("tmp")).toBeUndefined();
    expect(pending[0]?.request).toEqual({
      changes: [{ id: "real", value: 8, previous: 5 }],
    });
    await drain();
  });

  it("stages the queued change of a written edit in staged mode instead of sending it (fails when staged mode sends a follow-up)", async () => {
    const { core, answer, pending } = harness("staged");
    await core.record(cell("a", 5, 1));
    const done = core.saveAll();
    await core.record(cell("a", 8, 5));
    await answer({});
    await done;
    expect(pending).toHaveLength(0);
    expect(core.editOf("a")).toEqual({
      key: "a",
      change: cell("a", 8, 5),
      status: "staged",
    });
  });

  it("reports a queued change it cannot address as refused, not retryable and not kept (fails when it is kept, sent, or lost without a word)", async () => {
    const { core, answer, pending, refused } = harness("immediate", {
      readdress: () => null,
    });
    const first = core.record(cell("tmp", 5, 1));
    await core.record(cell("tmp", 8, 5));
    await answer({});
    await first;
    expect(pending).toHaveLength(0);
    expect(core.editOf("tmp")).toBeUndefined();
    expect(refused).toEqual([
      [
        {
          key: "tmp",
          change: cell("tmp", 8, 5),
          status: "refused",
          message: "$dms.block_save.unaddressed",
          retryable: false,
        },
      ],
    ]);
  });
});

describe("settling an answer by index: what stays", () => {
  it("refuses a change with its message and field, keeps it unless it says it cannot succeed, and joins the queued change (fails when field or retryable are lost, or the queued change is not merged in)", async () => {
    const { core, answer } = harness();
    const done = core.record(cell("a", 5, 1), cell("b", 6, 2));
    await core.record(cell("a", 8, 5));
    await answer({
      errors: [
        { index: 0, message: "Too many", field: "value" },
        { index: 1, message: "Locked", retryable: false },
      ],
    });
    await done;
    expect(core.editOf("a")).toEqual({
      key: "a",
      change: cell("a", 8, 1),
      status: "refused",
      message: "Too many",
      field: "value",
      retryable: true,
    });
    expect(core.editOf("b")).toMatchObject({
      status: "refused",
      message: "Locked",
      retryable: false,
    });
    expect(core.sendable.value.map((edit) => edit.key)).toEqual(["a"]);
  });

  it("drops a refused edit whose queued change puts it back as it was, without telling (fails when the cancelled edit stays refused)", async () => {
    const { core, answer, refused } = harness();
    const done = core.record(cell("a", 5, 1));
    await core.record(cell("a", 9, 5));
    await core.record(cell("a", 1, 9));
    await answer({ errors: [{ index: 0, message: "Too many" }] });
    await done;
    expect(core.editOf("a")).toBeUndefined();
    expect(refused).toEqual([]);
  });

  it("keeps a conflict with what the route stores, whether the post was forced, and tells onConflict (fails when forced is lost or current is not kept)", async () => {
    const { core, answer, conflicts } = harness();
    const done = core.record(cell("a", 5, 1));
    await answer({ confirm: { title: "Sure?" } });
    await answer({
      conflicts: [{ index: 0, current: 3, message: "Changed by Ann" }],
    });
    await done;
    expect(core.editOf("a")).toEqual({
      key: "a",
      change: cell("a", 5, 1),
      status: "conflict",
      message: "Changed by Ann",
      current: 3,
      forced: true,
    });
    expect(conflicts).toEqual([core.editOf("a")]);
  });

  it("keeps a conflict whose queued change puts the value back, with that change, and tells onConflict (fails when the conflict is dropped without a word while the route stores another value)", async () => {
    const { core, answer, conflicts } = harness();
    const done = core.record(cell("a", 2, 1));
    await core.record(cell("a", 1, 2));
    await answer({ conflicts: [{ index: 0, current: 5 }] });
    await done;
    expect(core.editOf("a")).toEqual({
      key: "a",
      change: cell("a", 1, 2),
      status: "conflict",
      current: 5,
      forced: false,
    });
    expect(conflicts).toHaveLength(1);
  });
});

describe("settling an answer by index: what is told", () => {
  it("tells onAnswer the written changes in request order, and onRefused the refused ones in the order of the changes (fails when a callback follows the answer's order)", async () => {
    const { core, answer, answered, saved, refused } = harness();
    const done = core.record(cell("a", 5, 1), cell("b", 6, 2), cell("c", 7, 3));
    const response: Reply = {
      errors: [
        { index: 2, message: "No c" },
        { index: 0, message: "No a" },
      ],
    };
    await answer(response);
    expect(await done).toBe(false);
    expect(answered).toEqual([{ response, written: [cell("b", 6, 2)] }]);
    expect(saved).toEqual([[cell("b", 6, 2)]]);
    expect(refused[0]?.map((edit) => edit.key)).toEqual(["a", "c"]);
  });

  it("tells onAnswer and neither onSaved nor onRefused's opposite when nothing was written or nothing refused (fails when onSaved reports an empty save)", async () => {
    const refusedAll = harness();
    const first = refusedAll.core.record(cell("a", 5, 1));
    await refusedAll.answer({ errors: [{ index: 0, message: "No" }] });
    await first;
    expect(refusedAll.answered).toHaveLength(1);
    expect(refusedAll.answered[0]?.written).toEqual([]);
    expect(refusedAll.saved).toEqual([]);
    expect(refusedAll.refused).toHaveLength(1);

    const writtenAll = harness();
    const second = writtenAll.core.record(cell("b", 5, 1));
    await writtenAll.answer({});
    await second;
    expect(writtenAll.refused).toEqual([]);
    expect(writtenAll.saved).toHaveLength(1);
  });
});
