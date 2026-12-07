import { readFile } from "node:fs/promises";
import path from "node:path";
import { GetResponsibleModule } from "@antelopejs/interface-core";
import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import {
  RegisterSaasMode,
  internal as saasModeInternal,
} from "@antelopejs/interface-dms/utils/saas-mode";
import { expect } from "chai";
import { type DoctorFinding, DOCTOR_CHECKS, runDoctor } from "../../../doctor";
import {
  type PlantedDoctorFixture,
  plantDoctorFixture,
} from "../../helpers/doctor-fixture";

const FIXTURE_FILE = "src/test/helpers/doctor-fixture.ts";

interface Expected {
  check: DoctorFinding["check"];
  subject: string;
  symbol: string;
  /** What the declaration's line holds. */
  declaration: string;
  pages: string[];
}

function planted(fixture: PlantedDoctorFixture): Expected[] {
  const { pages } = fixture;
  return [
    {
      check: "unguarded-route",
      subject: "GET /api/doctor-fixture/default/get",
      symbol: "FixtureDefaultAPI",
      declaration: "class FixtureDefaultAPI",
      pages: [],
    },
    {
      check: "unguarded-route",
      subject: "GET /api/doctor-fixture/open/ping",
      symbol: "FixtureOpenController.ping",
      declaration: "ping()",
      pages: [pages.dashboard],
    },
    {
      check: "action-permission-unchecked",
      subject: "POST /api/doctor-fixture/order-actions/refund",
      symbol: "FixtureOrderActionsController.refund",
      declaration: "refund(",
      pages: [pages.orders],
    },
    {
      check: "block-url-unguarded",
      subject: "GET /api/doctor-fixture/open/ping",
      symbol: "FixtureOpenController.ping",
      declaration: "ping()",
      pages: [pages.dashboard],
    },
    {
      check: "default-routes",
      subject: "GET /api/doctor-fixture/default/get",
      symbol: "FixtureDefaultAPI",
      declaration: "class FixtureDefaultAPI",
      pages: [],
    },
    {
      check: "untenanted-model",
      subject: "FixtureCoreRecord",
      symbol: "FixtureFixedModelAPI",
      declaration: "class FixtureFixedModelAPI",
      pages: [],
    },
    {
      check: "select-field-default-granted",
      subject: "FixtureOpenSelectAPI.name",
      symbol: "FixtureOpenSelectAPI",
      declaration: "class FixtureOpenSelectAPI",
      pages: [pages.openSelect],
    },
    {
      check: "exported-field-hidden",
      subject: "FixtureExportAPI.secret",
      symbol: "FixtureExportAPI",
      declaration: "class FixtureExportAPI",
      pages: [pages.exported],
    },
  ];
}

describe("[unit] doctor — a fixture with one planted mistake per check", () => {
  let fixture: PlantedDoctorFixture;
  let findings: DoctorFinding[];
  let projectPath: string;

  before(async () => {
    RegisterSaasMode();
    fixture = await plantDoctorFixture();
    ({ projectPath } = await GetRuntimeInfo());
    const report = await runDoctor();
    findings = report.findings.filter(({ source }) =>
      source.file?.endsWith(FIXTURE_FILE),
    );
  });

  after(() => {
    fixture.cleanup();
    const moduleId = GetResponsibleModule();
    if (moduleId) saasModeInternal.RegisterSaasMode.unregisterModule(moduleId);
  });

  it("reports exactly the planted mistakes, each at its own subject, symbol and pages, and none of the twins beside them (fails when a check misses its plant, flags a correct twin, or reports a page the finding does not concern)", () => {
    const expected = planted(fixture);

    expect(
      findings.map(({ check, subject, source, pages }) => ({
        check,
        subject,
        symbol: source.symbol,
        pages,
      })),
    ).to.deep.equal(
      expected.map(({ check, subject, symbol, pages }) => ({
        check,
        subject,
        symbol,
        pages,
      })),
    );
  });

  it("maps each finding to the line of the fixture that declares it (fails when a source map is read at the compiled position, or the class is placed at its first member)", async () => {
    const text = await readFile(
      path.resolve(projectPath, findings[0].source.file ?? ""),
      "utf8",
    );
    const lines = text.split("\n");

    for (const { source, check, subject } of findings) {
      const expected = planted(fixture).find(
        (entry) => entry.check === check && entry.subject === subject,
      );
      const line = lines[(source.line ?? 0) - 1] ?? "";
      expect(line, `${check} ${subject}`).to.include(expected?.declaration);
    }
  });

  it("covers every check the doctor has (fails when a check is added to the table without a plant)", () => {
    expect(new Set(findings.map(({ check }) => check))).to.deep.equal(
      new Set(DOCTOR_CHECKS),
    );
  });
});
