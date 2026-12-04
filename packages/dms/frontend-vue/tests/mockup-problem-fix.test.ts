import { describe, expect, it } from "vitest";
import { humanFix } from "../layers/dms-ui/app/entries/utils/mockupProblems";

describe("the fix line of a problem", () => {
  it.each([
    [
      'add one sentence saying what the page is for, { "op": "add", "path": "/pages/1/description", "value": "<x>" }',
      "Add one sentence saying what the page is for",
    ],
    [
      'set from to one of a, b, such as { "op": "replace", "path": "/p", "value": "a" }',
      "Set from to one of a, b",
    ],
    [
      "add a PeriodSelector block to the page",
      "Add a PeriodSelector block to the page",
    ],
  ])(
    "drops the JSON patch it quotes and starts with a capital (fails when the raw patch reaches the menu): %s",
    (fix, expected) => {
      expect(humanFix(fix)).toBe(expected);
    },
  );
});
