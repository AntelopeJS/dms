import { describe, expect, it } from "vitest";
import {
  importAfter,
  parseImport,
  previewAfter,
} from "../layers/dms-ui/app/entries/utils/designImport";
import {
  type DesignValues,
  parsePreview,
} from "../layers/dms-ui/app/entries/utils/designSystem";

const VALUES: DesignValues = {
  light: { "--ui-primary": "#171717" },
  dark: { "--ui-primary": "#e5e5e5" },
};
const INCREASED: DesignValues = {
  light: { "--ui-primary": "#000000" },
  dark: { "--ui-primary": "#ffffff" },
};
const DOCUMENT = { theme: {}, tokens: { base: {}, light: {}, dark: {} } };

const CASES = [
  ["without increasedContrast", {}, undefined],
  ["with increasedContrast", { increasedContrast: INCREASED }, INCREASED],
] as const;

describe("the answers the start screen reads", () => {
  it.each(CASES)(
    "reads an import answer %s, and draws its values with it when given (fails when an answer without it is refused, or one with it loses it)",
    (_case, extra, expected) => {
      const answer = parseImport({
        ok: true,
        data: {
          proposal: { rows: [], roles: {}, leftovers: [] },
          warnings: [],
          document: DOCUMENT,
          unwritten: [],
          compiled: { colors: {}, values: VALUES, ...extra },
          targets: {},
        },
      });

      expect(answer?.ok).toBe(true);
      const after = answer?.ok ? importAfter(answer.data) : undefined;
      expect(after?.values.light).toEqual(VALUES.light);
      expect(after?.values.increasedContrast).toEqual(expected);
    },
  );

  it.each(CASES)(
    "reads a preview answer %s for the DMS default (fails when an answer without it is refused, or one with it loses it)",
    (_case, extra, expected) => {
      const answer = parsePreview({
        ok: true,
        data: { values: VALUES, componentsCss: "", ui: {}, ...extra },
      });

      expect(answer?.ok).toBe(true);
      const after = answer?.ok
        ? previewAfter(DOCUMENT, answer.data)
        : undefined;
      expect(after?.values.dark).toEqual(VALUES.dark);
      expect(after?.values.increasedContrast).toEqual(expected);
      expect(after?.colors).toEqual({});
    },
  );
});
