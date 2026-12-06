// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  CANVAS_KEYS,
  comboKeys,
  isControlKey,
  isFieldKey,
  matchCanvasKeys,
  type CanvasKeyId,
} from "../layers/dms-ui/app/components/flow-canvas/canvasKeys";
import { MOCKUP_SHORTCUTS } from "../layers/dms-ui/app/entries/utils/mockupShortcuts";

function press(init: KeyboardEventInit): CanvasKeyId[] {
  return matchCanvasKeys(new KeyboardEvent("keydown", init));
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("the keys every canvas answers to", () => {
  it("are the combos the mockup's shortcuts table reads, the same objects (fails when the mockup keeps a copy of a combo)", () => {
    const shared = [
      "pointer_tool",
      "hand_tool",
      "fit_all",
      "undo",
      "redo",
    ] as const satisfies readonly CanvasKeyId[];
    for (const id of shared) {
      expect(MOCKUP_SHORTCUTS[id].combos).toBe(CANVAS_KEYS[id]);
    }
  });

  it("fires Shift+1 and Shift+0 by the key's place, whatever the layout types (fails when they are matched by the typed character)", () => {
    expect(press({ key: "!", code: "Digit1", shiftKey: true })).toEqual([
      "fit_all",
    ]);
    expect(press({ key: "1", code: "Digit1", shiftKey: true })).toEqual([
      "fit_all",
    ]);
    expect(press({ key: ")", code: "Digit0", shiftKey: true })).toEqual([
      "reset_zoom",
    ]);
    expect(press({ key: "0", code: "Digit0", shiftKey: true })).toEqual([
      "reset_zoom",
    ]);
  });

  it("leaves a digit alone without Shift, and with Ctrl or ⌘ held, which the browser's own page zoom uses (fails when 1 or 0 alone fits or resets)", () => {
    expect(press({ key: "1", code: "Digit1" })).toEqual([]);
    expect(press({ key: "0", code: "Digit0" })).toEqual([]);
    expect(
      press({ key: "0", code: "Digit0", ctrlKey: true, shiftKey: true }),
    ).toEqual([]);
    expect(
      press({ key: "1", code: "Digit1", metaKey: true, shiftKey: true }),
    ).toEqual([]);
  });

  it("separates undo from redo by Shift, and redo also answers to Ctrl+Y (fails when Shift+⌘Z undoes)", () => {
    expect(press({ key: "z", ctrlKey: true })).toEqual(["undo"]);
    expect(press({ key: "z", metaKey: true, shiftKey: true })).toEqual([
      "redo",
    ]);
    expect(press({ key: "y", ctrlKey: true })).toEqual(["redo"]);
    expect(press({ key: "z" })).toEqual([]);
  });

  it("fires the tools on V and H alone, and not under ⌘ or Alt (fails when ⌘V or Alt+H switch the tool)", () => {
    expect(press({ key: "v" })).toEqual(["pointer_tool"]);
    expect(press({ key: "H" })).toEqual(["hand_tool"]);
    expect(press({ key: "v", metaKey: true })).toEqual([]);
    expect(press({ key: "h", altKey: true })).toEqual([]);
  });

  it("prints a combination's keys in the order a keyboard shows them (fails when Shift comes after the digit)", () => {
    expect(comboKeys(CANVAS_KEYS.fit_all[0])).toEqual(["Shift", "1"]);
    expect(comboKeys(CANVAS_KEYS.redo[0])).toEqual(["meta", "Shift", "z"]);
  });
});

describe("whose key a press is", () => {
  function inside(markup: string): HTMLElement {
    const host = document.createElement("div");
    host.innerHTML = markup;
    document.body.append(host);
    const target = host.firstElementChild?.querySelector("[data-hit]");
    if (!(target instanceof HTMLElement)) throw new Error("no target");
    return target;
  }

  it("belongs to a field, a contenteditable or a dialog's content, and not to a plain element (fails when typing V in a field switches the tool)", () => {
    expect(isFieldKey(inside("<div><input data-hit></div>"))).toBe(true);
    expect(
      isFieldKey(inside("<div><textarea data-hit></textarea></div>")),
    ).toBe(true);
    const editable = inside(
      '<div><div contenteditable="true" data-hit></div></div>',
    );
    Object.defineProperty(editable, "isContentEditable", { value: true });
    expect(isFieldKey(editable)).toBe(true);
    expect(
      isFieldKey(inside('<div role="dialog"><span data-hit></span></div>')),
    ).toBe(true);
    expect(isFieldKey(inside("<div><span data-hit></span></div>"))).toBe(false);
  });

  it("is a button's or a link's own to press with Space, and not a plain element's (fails when Space on a focused button holds the Hand)", () => {
    expect(isControlKey(inside("<div><button data-hit></button></div>"))).toBe(
      true,
    );
    expect(isControlKey(inside('<div><a href="/x" data-hit></a></div>'))).toBe(
      true,
    );
    expect(isControlKey(inside("<div><span data-hit></span></div>"))).toBe(
      false,
    );
  });
});
