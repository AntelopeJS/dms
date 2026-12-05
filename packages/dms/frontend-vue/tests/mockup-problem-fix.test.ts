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
      "Fixture churn has the wrong shape for KpiCard",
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

const ONE_OF_EACH_KIND: ReadonlyArray<[string, string]> = [
  [
    'extends "dms-members.members-list", which no running module registers: the viewer draws the page\'s blocks alone',
    "Module page dms-members.members-list is not installed",
  ],
  [
    'fixture "churn" read by KpiCard at /pages/1/tree/1: must be an object { value, delta?, label? }, got [{"month":"jan","value":12},{"month":"feb","value":15},{"month":"mar","value":19}]…',
    "Fixture churn has the wrong shape for KpiCard",
  ],
  [
    'fixture "churn" read by KpiCard at /pages/1/tree/1: value must be a number, got "12"',
    "Fixture churn has the wrong shape for KpiCard",
  ],
  [
    'fixture "churn" read by KpiCard at /pages/1/tree/1: value is missing: it must be a number',
    "Fixture churn has the wrong shape for KpiCard",
  ],
  [
    'fixture "churn" read by KpiCard at /pages/1/tree/1: the block reads no "foo": it reads { value, delta? }',
    "Fixture churn has the wrong shape for KpiCard",
  ],
  [
    'fixture "churn" read by KpiCard at /pages/1/tree/1: delta needs a PeriodSelector on the page; the built page shows no change figure without one',
    'fixture "churn" read by KpiCard: delta needs a PeriodSelector on the page',
  ],
  [
    'before "stats" names no block dms-members.members-list declares: a running page appends the blocks at its end, where the viewer draws them. The blocks it declares here are table, header',
    'before "stats" names no block dms-members.members-list declares',
  ],
  [
    "modules: the mockup installs dms-members (@antelopejs/dms-members), which the project does not have: run `pnpm add @antelopejs/dms-members` in the project, then restart the backend",
    "Module dms-members is not installed",
  ],
  [
    "modules: the mockup installs dms-members (@antelopejs/dms-members), which antelope.config.ts disables: enable it from the Modules page or in antelope.config.ts, then restart the backend",
    "Module dms-members is disabled",
  ],
  [
    "modules: the mockup installs dms-members (@antelopejs/dms-members), which antelope.config.ts declares but the backend does not run: read the backend log for why it did not start",
    "Module dms-members is not running",
  ],
  [
    'ResourceForm has no mode "edit", so the mockup draws the form editable: a mode is one of "view", "edit"',
    'ResourceForm has no mode "edit"',
  ],
  [
    'TableView quickFilters: column "name" (string) has no values to pick, so the toolbar leaves it out',
    'TableView quickFilters: column "name" (string) has no values to pick',
  ],
  [
    'KpiCard does not know the key "to", so the mockup draws nothing from it',
    'KpiCard does not know the key "to"',
  ],
  [
    'page "customers" has no description, so the built page\'s menu entry and header show none',
    'page "customers" has no description',
  ],
];

describe("every warning kind the backend emits", () => {
  it.each(ONE_OF_EACH_KIND)(
    "heads its row with one short line and no JSON (fails when a backend sentence or a fixture's JSON reaches the menu): %s",
    (message, expected) => {
      const headline = humanMessage(message);
      expect(headline).toBe(expected);
      expect(headline).not.toMatch(/[\n[\]]|\{"|got /);
      expect(headline.length).toBeLessThanOrEqual(90);
    },
  );

  it("shortens the fixture fix to a human line", () => {
    expect(
      humanFix("rewrite the fixture as { value, delta?, label?, unit? }"),
    ).toBe("Rewrite the fixture to the shape the block reads");
  });
});
