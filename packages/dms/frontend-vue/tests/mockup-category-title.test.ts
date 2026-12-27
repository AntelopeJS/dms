import { describe, expect, it } from "vitest";
import { useMockupSectionEditing } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSectionEditing";
import { overviewSectionText } from "../layers/dms-ui/app/entries/utils/overviewSectionText";
import type { MockupSectionEdit } from "../layers/dms-ui/app/entries/utils/mockupSections";

const WORDS = new Map([["$helio", "Helio"]]);
const localize = (title: string) => WORDS.get(title) ?? title;

/** The edits of renaming a section titled `title` to what `type` makes of the field's text. */
function rename(title: string, type: (shown: string) => string) {
  const edits: MockupSectionEdit[] = [];
  const editing = useMockupSectionEditing({
    sections: () => [],
    edit: (edit) => edits.push(edit),
    t: (key) => key,
    localize,
  });
  editing.startRename({ id: "helio", title });
  const shown = editing.draft.value;
  editing.draft.value = type(shown);
  editing.commitName();
  return { shown, edits };
}

describe("a category title that is a translation key", () => {
  it("names the Overview's row by its translation, a typed title as typed (fails when the key is drawn)", () => {
    const words = { t: (key: string) => key, processI18n: localize };
    const text = (title: string) =>
      overviewSectionText({ category: { id: "c", title } }, words);

    expect([text("$helio"), text("Field work")]).toEqual([
      "Helio",
      "Field work",
    ]);
  });

  it("opens the rename field on the translation and keeps the key when it is left as is (fails when the field holds the key or the translation replaces it)", () => {
    expect(rename("$helio", (shown) => ` ${shown} `)).toEqual({
      shown: "Helio",
      edits: [],
    });
  });

  it("saves a new title as typed (fails when a rename of a key title is dropped)", () => {
    expect(rename("$helio", () => "Solar").edits).toEqual([
      { kind: "updateCategory", category: "helio", title: "Solar" },
    ]);
  });
});
