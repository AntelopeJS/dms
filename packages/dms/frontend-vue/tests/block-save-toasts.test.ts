// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cell } from "./helpers/block-save-harness";
import {
  actionOf,
  shownToast,
  wiring,
  words,
} from "./helpers/block-save-wiring";

const wired = wiring();
beforeEach(wired.install);
afterEach(wired.uninstall);

const SAVED = words("dms.block_save.saved_toast", { count: 1 });

describe("the Saved toast", () => {
  it("offers Undo for the default six seconds (fails when the Undo action or the default duration is missing)", async () => {
    const { block, route } = wired.mount();
    const done = block.record(cell("a", 5, 1));
    await route.answer({});
    await done;
    expect(wired.toasts.map(shownToast)).toEqual([
      {
        title: SAVED,
        color: "success",
        duration: 6000,
        actions: ["dms.block_save.undo"],
      },
    ]);
  });

  it("lasts as many seconds as undoSeconds says, and offers no Undo when it is 0 or the block gives no inverse, the message then up as long as by default (fails when the duration or the Undo ignores them, or when a message is gone in a second)", async () => {
    const long = wired.mount({ undoSeconds: () => 10 });
    const first = long.block.record(cell("a", 5, 1));
    await long.route.answer({});
    await first;
    expect(shownToast(wired.toasts[0]).duration).toBe(10_000);

    const none = wired.mount({
      undoSeconds: () => 0,
      inverse: undefined,
    });
    const second = none.block.record(cell("b", 5, 1));
    await none.route.answer({ message: "Hours changed" });
    await second;
    expect(wired.toasts.map(shownToast).at(-1)).toEqual({
      title: "Hours changed",
      color: "success",
      duration: 6000,
      actions: [],
    });
  });

  it("shows no toast when there is neither a message nor an Undo to offer (fails when every autosave pops a toast)", async () => {
    const { block, route } = wired.mount({ undoSeconds: () => 0 });
    const done = block.record(cell("a", 5, 1));
    await route.answer({});
    await done;
    expect(wired.toasts).toEqual([]);
  });

  it("writes the inverse once when Undo is clicked twice, then says so (fails when a double click sends the inverse again)", async () => {
    const { block, route } = wired.mount();
    const done = block.record(cell("a", 5, 1));
    await route.answer({});
    await done;
    const undo = actionOf(wired.toasts[0], "dms.block_save.undo");
    undo.onClick();
    undo.onClick();
    expect(route.sent).toHaveLength(2);
    expect(route.sent[1]).toEqual({ changes: [cell("a", 1, 5)] });
    await route.answer({});
    expect(route.sent).toHaveLength(2);
    expect(wired.toasts.map(shownToast).at(-1)).toMatchObject({
      title: "dms.block_save.undone",
      color: "neutral",
    });
  });

  it("tells when the Undo failed (fails when a failed Undo says the changes were undone)", async () => {
    const { block, route } = wired.mount();
    const done = block.record(cell("a", 5, 1));
    await route.answer({});
    await done;
    actionOf(wired.toasts[0], "dms.block_save.undo").onClick();
    await route.answer({ errors: [{ index: 0, message: "No" }] });
    expect(wired.toasts.map(shownToast).at(-1)).toMatchObject({
      title: "dms.block_save.undo_failed",
      color: "error",
    });
  });

  it("keeps a message the route says to read in full until it is closed, and never replaces it (fails when it closes after the Undo seconds or the next save removes it)", async () => {
    const { block, route } = wired.mount();
    const answers = [
      { message: "First hours", messageStays: true },
      {},
      { message: "Second hours", messageStays: true },
      {},
    ];
    for (const [index, reply] of answers.entries()) {
      const done = block.record(cell(`k${index}`, 5, 1));
      await route.answer(reply);
      await done;
    }
    expect(wired.toasts.map((toast) => [toast.title, toast.duration])).toEqual([
      ["First hours", 0],
      [SAVED, 6000],
      ["Second hours", 0],
      [SAVED, 6000],
    ]);
    expect(wired.removed).toEqual([2]);
  });
});

describe("the toast of refused changes", () => {
  it("names the change for one refusal and counts several, with the first message and a Retry that writes them again in one request (fails when the title, the description or the Retry is wrong, or Retry posts once per change)", async () => {
    const one = wired.mount();
    const first = one.block.record(cell("a", 5, 1));
    await one.route.answer({ errors: [{ index: 0, message: "Too many" }] });
    await first;
    expect(wired.toasts[0]).toMatchObject({
      title: words("dms.block_save.failed", { title: "Cell a" }),
      description: "Too many",
      color: "warning",
    });

    const many = wired.mount();
    const second = many.block.record(cell("b", 5, 1), cell("c", 6, 2));
    await many.route.answer({
      errors: [
        { index: 0, message: "No b" },
        { index: 1, message: "No c" },
      ],
    });
    await second;
    const toast = wired.toasts[1];
    expect(shownToast(toast)).toMatchObject({
      title: words("dms.block_save.not_saved_toast", { count: 2 }),
      actions: ["dms.block_save.retry"],
    });
    expect(toast?.description).toBe("No b");
    actionOf(toast, "dms.block_save.retry").onClick();
    expect(many.route.pending.map((one) => one.request)).toEqual([
      { changes: [cell("b", 5, 1), cell("c", 6, 2)] },
    ]);
  });

  it("offers no Retry when a change cannot succeed (fails when a Retry is offered for a refusal that says it cannot succeed)", async () => {
    const { block, route } = wired.mount();
    const done = block.record(cell("a", 5, 1));
    await route.answer({
      errors: [{ index: 0, message: "Locked", retryable: false }],
    });
    await done;
    expect(shownToast(wired.toasts[0]).actions).toEqual([]);
  });

  it("shows a refusal that names a field when no form shows it (fails when a block with no form drops the toast of a field refusal)", async () => {
    const { block, route } = wired.mount();
    const done = block.record(cell("a", 5, 1));
    await route.answer({
      errors: [{ index: 0, message: "Too many", field: "value" }],
    });
    await done;
    expect(wired.toasts).toMatchObject([
      {
        title: words("dms.block_save.failed", { title: "Cell a" }),
        description: "Too many",
      },
    ]);
  });

  it("shows no toast for the refusals a form shows under their field, and still tells the block (fails when a refusal the form shows pops a toast or onRefused is not forwarded)", async () => {
    const told: number[] = [];
    const { block, route } = wired.mount({
      isShownByForm: (edit) => edit.field !== undefined,
      onRefused: () => {
        told.push(wired.toasts.length);
      },
    });
    const withField = block.record(cell("a", 5, 1));
    await route.answer({
      errors: [{ index: 0, message: "Too many", field: "value" }],
    });
    await withField;
    expect(wired.toasts).toEqual([]);
    const without = block.record(cell("b", 5, 1));
    await route.answer({ errors: [{ index: 0, message: "No" }] });
    await without;
    expect(told).toEqual([0, 1]);
    expect(wired.toasts).toHaveLength(1);
  });

  it("covers only the refusals the form does not show, with a Retry for those (fails when a shown refusal is counted or retried with the others)", async () => {
    const { block, route } = wired.mount({
      isShownByForm: (edit) => edit.key === "a",
    });
    const done = block.record(cell("a", 5, 1), cell("b", 6, 2));
    await route.answer({
      errors: [
        { index: 0, message: "Too many", field: "value" },
        { index: 1, message: "No b", field: "value" },
      ],
    });
    await done;
    const [toast] = wired.toasts;
    expect(wired.toasts).toHaveLength(1);
    expect(toast).toMatchObject({
      title: words("dms.block_save.failed", { title: "Cell b" }),
      description: "No b",
    });
    actionOf(toast, "dms.block_save.retry").onClick();
    expect(route.pending.map((one) => one.request)).toEqual([
      { changes: [cell("b", 6, 2)] },
    ]);
  });
});

describe("the toast of a conflict", () => {
  it("says what changed with Overwrite and Discard for a day, and the route's message when it gives one (fails when the actions, the tone or the description are wrong)", async () => {
    const { block, route } = wired.mount();
    const first = block.record(cell("a", 5, 1), cell("b", 6, 2));
    await route.answer({
      conflicts: [
        { index: 0, current: 3, message: "Changed by Ann" },
        { index: 1, current: 4 },
      ],
    });
    await first;
    const [named, plain] = wired.toasts;
    expect(named).toMatchObject({
      title: words("dms.block_save.conflict_title", { title: "Cell a" }),
      description: "Changed by Ann",
      color: "warning",
      duration: 86_400_000,
    });
    expect(plain?.description).toBe("dms.block_save.conflict_description");
    expect(
      named?.actions?.map(({ label, color, variant }) => ({
        label,
        color,
        variant,
      })),
    ).toEqual([
      { label: "dms.block_save.overwrite", color: "warning", variant: "solid" },
      { label: "dms.block_save.discard", color: "neutral", variant: "outline" },
    ]);
  });

  it("writes the change over what the route stores on Overwrite, and drops it on Discard (fails when Overwrite lacks the flag or Discard keeps the edit)", async () => {
    const { block, route } = wired.mount();
    const first = block.record(cell("a", 5, 1), cell("b", 6, 2));
    await route.answer({
      conflicts: [
        { index: 0, current: 3 },
        { index: 1, current: 4 },
      ],
    });
    await first;
    actionOf(wired.toasts[0], "dms.block_save.overwrite").onClick();
    expect(route.pending[0]?.request).toEqual({
      changes: [cell("a", 5, 1)],
      overwrite: true,
    });
    actionOf(wired.toasts[1], "dms.block_save.discard").onClick();
    expect(block.editOf("b")).toBeUndefined();
    await route.drain();
  });

  it("leaves a later edit of the key alone when the conflict was settled another way (fails when an old toast's Discard drops the new change)", async () => {
    const { block, route } = wired.mount({ mode: () => "staged" });
    await block.record(cell("a", 5, 1));
    const save = block.saveAll();
    await route.answer({ conflicts: [{ index: 0, current: 3 }] });
    await save;
    const overwrite = block.overwrite("a");
    await route.answer({});
    await overwrite;
    await block.record(cell("a", 9, 5));
    actionOf(wired.toasts[0], "dms.block_save.discard").onClick();
    expect(block.editOf("a")).toEqual({
      key: "a",
      change: cell("a", 9, 5),
      status: "staged",
    });
  });
});

describe("what the block is told besides the toasts", () => {
  it("passes every save, conflict, gone change and Undo on to the block (fails when a toast swallows a callback the block needs for its status)", async () => {
    const told: string[] = [];
    const { block, route } = wired.mount({
      onSaved: (written) => told.push(`saved ${written.length}`),
      onConflict: (edit) => told.push(`conflict ${edit.key}`),
      onGone: (edits) => told.push(`gone ${edits.length}`),
      onUndone: (isUndone) => told.push(`undone ${String(isUndone)}`),
    });
    const first = block.record(
      cell("a", 5, 1),
      cell("b", 6, 2),
      cell("c", 7, 3),
    );
    await route.answer({
      conflicts: [{ index: 1, current: 4 }],
      errors: [{ index: 2, message: "Gone", code: "notFound" }],
    });
    await first;
    const saved = wired.toasts.find((toast) => toast.color === "success");
    actionOf(saved, "dms.block_save.undo").onClick();
    await route.answer({});
    expect(told).toEqual(["gone 1", "conflict b", "saved 1", "undone true"]);
  });
});

describe("the toast of a change whose target is gone", () => {
  it("tells one toast per change (fails when the changes share a toast)", async () => {
    const { block, route } = wired.mount();
    const done = block.record(cell("a", 5, 1), cell("b", 6, 2));
    await route.answer({
      errors: [
        { index: 0, message: "Gone", code: "notFound" },
        { index: 1, message: "Gone", code: "notFound" },
      ],
    });
    await done;
    expect(wired.toasts.map((toast) => [toast.title, toast.color])).toEqual([
      [words("dms.block_save.gone", { title: "Cell a" }), "neutral"],
      [words("dms.block_save.gone", { title: "Cell b" }), "neutral"],
    ]);
  });
});
