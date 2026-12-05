import { describe, expect, it } from "vitest";
import { mockupProblems } from "../layers/dms-ui/app/entries/utils/mockupProblems";

const ISSUE = {
  path: "/modules/0",
  message:
    'no module has the id "dms-members": the modules are ai, api, auth, mailing, media, saas',
  title: 'No module has the id "dms-members"',
  hint: "Use the id of a catalog module",
};

const WARNING = {
  path: "/pages/0/tree/0/options/to",
  message: 'KpiCard does not know the key "to": so the mockup draws nothing',
  title: 'KpiCard does not know the key "to"',
  hint: "Remove the key",
};

describe("the rows of the Problems menu", () => {
  it("heads an error row with its short title and hint, as a warning row, and not with the backend's sentence (fails when an issue row shows its message)", () => {
    const rows = mockupProblems([ISSUE], [WARNING], undefined, new Map());

    expect(
      rows.map(({ severity, message, fix }) => ({ severity, message, fix })),
    ).toEqual([
      {
        severity: "error",
        message: 'No module has the id "dms-members"',
        fix: "Use the id of a catalog module",
      },
      {
        severity: "warning",
        message: 'KpiCard does not know the key "to"',
        fix: "Remove the key",
      },
    ]);
  });
});
