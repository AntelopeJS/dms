import { describe, expect, it } from "vitest";
import en from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import fr from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";

const NAMES = [
  {
    locale: "fr",
    mockup: fr.dms.mockup,
    name: "Diagramme",
    old: "vue d’ensemble",
  },
  { locale: "en", mockup: en.dms.mockup, name: "Diagram", old: "overview" },
] as const;

describe("the explorer of every page is the Diagram", () => {
  it.each(NAMES)(
    "names its tab and the way back to it Diagram in $locale (fails when the tab still reads Pages, or the back button another name)",
    ({ mockup, name }) => {
      expect(mockup.view_pages).toBe(name);
      expect(mockup.back_diagram).toBe(name);
      expect(mockup.shortcut_group_overview).toBe(name);
    },
  );

  it.each(NAMES)(
    "speaks of the diagram, never the overview, where it closes a page or fits every page in $locale (fails when a string still calls it the Overview)",
    ({ mockup, name, old }) => {
      for (const text of [
        mockup.close_page,
        mockup.shortcut_close_page,
        mockup.shortcut_fit_all,
      ]) {
        expect(text.toLowerCase()).toContain(name.toLowerCase());
        expect(text.toLowerCase()).not.toContain(old);
      }
    },
  );

  it.each(NAMES)(
    "keeps the Diagram name of the database sub-tab in $locale (fails when the rename reaches the database's own diagram)",
    ({ mockup, name }) => {
      expect(mockup.database_view_diagram).toBe(name);
    },
  );
});
