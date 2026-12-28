import { describe, expect, it } from "vitest";
import { DESIGN_PRESETS } from "@antelopejs/dms-design";
import en from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import fr from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";

describe.each([
  ["English", en],
  ["French", fr],
])("the %s texts of the dashboard", (_, texts) => {
  it("tell when a table shortcut works in the reader's words (fails when a condition names an option of the code)", () => {
    const { shift_n, shift_a, delete: remove } = texts.dms.shortcuts.tableview;
    for (const { condition } of [shift_n, shift_a, remove])
      expect(condition).not.toMatch(/[a-z][A-Z]/);
  });

  it("offer every preset that ships to the agent that reads a logo", () => {
    for (const preset of DESIGN_PRESETS)
      expect(texts.dms.mockup.design_system.logo_prompt).toContain(preset);
  });
});
