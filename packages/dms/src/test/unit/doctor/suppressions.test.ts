import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import type { DoctorFinding } from "../../../doctor/findings";
import {
  SUPPRESSIONS_FILE,
  SuppressionsError,
  applySuppressions,
  readSuppressions,
} from "../../../doctor/suppressions";

function finding(
  check: DoctorFinding["check"],
  subject: string,
): DoctorFinding {
  return {
    check,
    subject,
    source: { symbol: "Controller" },
    message: "wrong",
    fix: "fix it",
    pages: [],
  };
}

async function failureOf(projectPath: string): Promise<Error | undefined> {
  try {
    await readSuppressions(projectPath);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error : undefined;
  }
}

describe("[unit] doctor suppressions", () => {
  let projectPath: string;

  beforeEach(async () => {
    projectPath = await mkdtemp(join(tmpdir(), "dms-doctor-suppressions-"));
  });

  afterEach(async () => {
    await rm(projectPath, { recursive: true, force: true });
  });

  it("drops a finding on its check and its subject, and keeps one that shares only one of them (fails when a suppression matches on the subject alone, or on a prefix of it)", () => {
    const suppressions = [
      {
        check: "unguarded-route" as const,
        subject: "GET /api/ping",
        reason: "health probe",
      },
    ];
    const kept = [
      finding("block-url-unguarded", "GET /api/ping"),
      finding("unguarded-route", "GET /api/ping/deep"),
    ];

    expect(
      applySuppressions(
        [finding("unguarded-route", "GET /api/ping"), ...kept],
        suppressions,
      ),
    ).to.deep.equal(kept);
  });

  it("reads none from a project without the file (fails when a missing file fails the run)", async () => {
    expect(await readSuppressions(projectPath)).to.deep.equal([]);
  });

  it("reads the file's entries (fails when the reason is dropped)", async () => {
    const entries = [
      {
        check: "default-routes",
        subject: "GET /api/demo/get",
        reason: "playground demo",
      },
    ];
    await writeFile(
      join(projectPath, SUPPRESSIONS_FILE),
      JSON.stringify(entries),
    );

    expect(await readSuppressions(projectPath)).to.deep.equal(entries);
  });

  it("fails naming the file and the issue when an entry has an unknown check, no reason or an extra key (fails when a typo in a check id silently suppresses nothing)", async () => {
    const cases = [
      {
        entry: { check: "unguarded-routes", subject: "GET /x", reason: "typo" },
        issue: "0.check",
      },
      {
        entry: { check: "unguarded-route", subject: "GET /x" },
        issue: "0.reason",
      },
      {
        entry: {
          check: "unguarded-route",
          subject: "GET /x",
          reason: "r",
          note: "n",
        },
        issue: "note",
      },
    ];
    for (const { entry, issue } of cases) {
      await writeFile(
        join(projectPath, SUPPRESSIONS_FILE),
        JSON.stringify([entry]),
      );

      const failure = await failureOf(projectPath);

      expect(failure).to.be.instanceOf(SuppressionsError);
      expect(failure?.message).to.include(SUPPRESSIONS_FILE);
      expect(failure?.message).to.include(issue);
    }
  });

  it("fails naming the file when it is not JSON", async () => {
    await writeFile(join(projectPath, SUPPRESSIONS_FILE), "[{");

    const failure = await failureOf(projectPath);

    expect(failure).to.be.instanceOf(SuppressionsError);
    expect(failure?.message).to.include(SUPPRESSIONS_FILE);
  });
});
