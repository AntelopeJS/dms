// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import BlockSaveReviewList from "../layers/dms-ui/app/entries/components/block-save/BlockSaveReviewList";
import {
  confirmLeave,
  hasUnsavedChanges,
} from "../layers/dms-ui/app/entries/composables/unsaved-changes/registry";
import { cell } from "./helpers/block-save-harness";
import { wiring, words } from "./helpers/block-save-wiring";
import { defined } from "./helpers/defined";

const wired = wiring();
beforeEach(wired.install);
afterEach(wired.uninstall);

describe("the question of the route", () => {
  it("is asked in the DMS's dialog with its words, a default Continue label and a warning tone (fails when the label, the tone or the translated key is lost)", async () => {
    const { block, route } = wired.mount();
    const done = block.record(cell("a", 5, 1));
    await route.answer({
      confirm: { title: "$dms.overbooked", message: "Go on?" },
    });
    expect(wired.dialogs).toEqual([
      {
        title: "dms.overbooked",
        description: "Go on?",
        confirmLabel: "dms.block_save.confirm",
        color: "warning",
        icon: "i-ph-question",
      },
    ]);
    expect(route.pending[0]?.request).toEqual({
      changes: [cell("a", 5, 1)],
      force: true,
    });
    await route.answer({});
    await done;
  });

  it("uses the label the route gives, and posts nothing again when the user declines (fails when a declined question writes anyway)", async () => {
    wired.decision.confirm = false;
    const { block, route } = wired.mount();
    const done = block.record(cell("a", 5, 1));
    await route.answer({
      confirm: { title: "Sure?", confirmLabel: "Book anyway" },
    });
    expect(await done).toBe(false);
    expect(wired.dialogs[0]?.confirmLabel).toBe("Book anyway");
    expect(route.sent).toHaveLength(1);
  });
});

describe("the review before a save", () => {
  const staged = { mode: () => "staged" as const, review: () => true };

  it("lists the changes in a dialog whose body is the review list and whose confirm saves them (fails when the dialog is skipped, its counts are wrong, or the confirm does not save)", async () => {
    const { block, route } = wired.mount(staged);
    await block.record(cell("a", 5, 1), cell("b", 6, 2));
    const requested = block.requestSave();
    await Promise.resolve();
    const [dialog] = wired.dialogs;
    expect(dialog).toMatchObject({
      title: words("dms.block_save.review.title", { count: 2 }),
      description: "dms.block_save.review.description",
      confirmLabel: words("dms.block_save.save_label", { count: 2 }),
      cancelLabel: "dms.block_save.review.back",
      color: "primary",
    });
    const body = defined(dialog?.body?.());
    expect(body).toMatchObject({ type: BlockSaveReviewList });
    expect(route.sent).toHaveLength(0);
    const confirming = defined(dialog?.onConfirm)({});
    expect(route.pending[0]?.request).toEqual({
      changes: [cell("a", 5, 1), cell("b", 6, 2)],
    });
    await route.answer({});
    await confirming;
    await requested;
  });

  it("saves at once when the block does not ask for a review (fails when the dialog opens without review)", async () => {
    const { block, route } = wired.mount({ mode: () => "staged" });
    await block.record(cell("a", 5, 1));
    const requested = block.requestSave();
    expect(wired.dialogs).toEqual([]);
    expect(route.pending).toHaveLength(1);
    await route.answer({});
    await requested;
  });

  it("does nothing when nothing is sendable or a save is running (fails when it opens an empty review or saves twice)", async () => {
    const { block, route } = wired.mount(staged);
    await block.requestSave();
    expect(wired.dialogs).toEqual([]);
    await block.record(cell("a", 5, 1));
    const saving = block.saveAll();
    await block.record(cell("b", 6, 2));
    expect(block.sendable.value).toHaveLength(1);
    await block.requestSave();
    expect(wired.dialogs).toEqual([]);
    expect(route.sent).toHaveLength(1);
    await route.answer({});
    await saving;
  });
});

describe("the leave guard", () => {
  it("asks before leaving while a change is staged, and asks nothing once it is saved (fails when a staged change leaves unguarded or a saved one still asks)", async () => {
    const { block, route } = wired.mount({ mode: () => "staged" });
    expect(hasUnsavedChanges()).toBe(false);
    await block.record(cell("a", 5, 1));
    expect(hasUnsavedChanges()).toBe(true);
    wired.decision.confirm = false;
    expect(await confirmLeave()).toBe(false);
    expect(wired.dialogs.map((dialog) => dialog.title)).toEqual([
      "dms.leave_guard.title",
    ]);
    const saving = block.saveAll();
    await route.answer({});
    await saving;
    expect(hasUnsavedChanges()).toBe(false);
    expect(await confirmLeave()).toBe(true);
    expect(wired.dialogs).toHaveLength(1);
  });

  it("guards a change the route refused and one still waiting behind a write, but not one being written alone (fails when a refused change leaves unguarded)", async () => {
    const { block, route } = wired.mount();
    const first = block.record(cell("a", 5, 1));
    expect(hasUnsavedChanges()).toBe(false);
    await block.record(cell("a", 8, 5));
    expect(hasUnsavedChanges()).toBe(true);
    await route.answer({ errors: [{ index: 0, message: "No" }] });
    await first;
    expect(hasUnsavedChanges()).toBe(true);
  });
});
