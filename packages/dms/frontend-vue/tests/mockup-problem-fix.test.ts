import { describe, expect, it } from "vitest";
import {
  humanFix,
  humanMessage,
} from "../layers/dms-ui/app/entries/utils/mockupProblems";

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

describe("the message of a problem", () => {
  it.each([
    [
      'page "customers" has no description, so the built page\'s menu entry and header show none',
      'page "customers" has no description',
    ],
    [
      'fixture "churn" read by KpiCard at /pages/1/tree/1: value must be a number',
      'fixture "churn" read by KpiCard: value must be a number',
    ],
    [
      'TableView quickFilters: column "name" (string) has no values to pick, so the toolbar leaves it out. A quick filter needs a select.',
      'TableView quickFilters: column "name" (string) has no values to pick',
    ],
    [
      'KpiCard does not know the key "to"',
      'KpiCard does not know the key "to"',
    ],
  ])(
    "keeps what is wrong, and drops the pointer, the consequence and the second sentence (fails when a backend paragraph reaches the menu): %s",
    (message, expected) => {
      expect(humanMessage(message)).toBe(expected);
    },
  );
});
