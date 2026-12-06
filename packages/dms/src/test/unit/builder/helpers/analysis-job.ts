import fs from "node:fs";
import path from "node:path";
import type {
  ProfileRequest,
  ReferenceCheck,
  RelationDescription,
} from "@antelopejs/interface-database-catalog";
import type {
  AnalysisState,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import {
  AnalyseDatabase,
  GetAnalysis,
} from "../../../../implementations/dms-builder";
import type { CatalogConnection } from "../../../../implementations/dms-builder/engine";
import {
  Column,
  INFO,
  Profiled,
  Reference,
  Relation,
} from "../analysis-catalog";
import { expectOk } from "../harness";

export const MODULE = "erp-tables";
export const POLL_MS = 5;
export const MEASURE_CONCURRENCY = 4;

const ORDER_CUSTOMER = Reference(
  "erp.orders",
  "customer_code",
  "erp.customers",
  "code",
);

export const RELATIONS: RelationDescription[] = [
  Relation({
    relation: "erp.customers",
    key: ["code"],
    columns: [Column("code", "string"), Column("name", "string")],
    referencedBy: [ORDER_CUSTOMER],
  }),
  Relation({
    relation: "erp.orders",
    key: ["id"],
    columns: [
      Column("id", "string"),
      Column("customer_code", "string"),
      Column("reference", "string"),
    ],
    references: [ORDER_CUSTOMER],
  }),
  Relation({
    relation: "erp.invoices",
    key: ["id"],
    columns: [
      Column("id", "number"),
      Column("number", "string"),
      Column("order_id", "string"),
    ],
  }),
  Relation({
    relation: "erp.people",
    key: ["id"],
    columns: [Column("id", "number")],
    unmappable: "SELECT is granted on some columns only",
  }),
];

export const LABELS = new Map([
  ["erp.customers", "name"],
  ["erp.orders", "reference"],
  ["erp.invoices", "number"],
]);

function described(relation: string): RelationDescription {
  const found = RELATIONS.find(
    (candidate) => `${candidate.schema}.${candidate.name}` === relation,
  );
  if (!found) {
    throw new Error(`No relation ${relation}`);
  }
  return found;
}

/** The calls the analysis made, in order, by function. */
export const calls: string[] = [];

export function catalogOver(
  relations: RelationDescription[],
): Partial<CatalogConnection> {
  return {
    async Info() {
      calls.push("Info");
      return INFO;
    },
    async ListRelations() {
      calls.push("ListRelations");
      return relations;
    },
    async DescribeRelations(names: string[]) {
      calls.push(`DescribeRelations:${names.join(",")}`);
      return names.map(described);
    },
    async Profile(request: ProfileRequest) {
      calls.push(`Profile:${request.relation}`);
      const label = LABELS.get(request.relation);
      return Profiled(
        request.relation,
        10,
        label ? { [label]: { traits: ["label-candidate"] } } : {},
      );
    },
    async CheckReference(check: ReferenceCheck) {
      calls.push(`CheckReference:${check.from.relation}.${check.from.column}`);
      return {
        status: "ok",
        value: {
          containment: 1,
          checkedRows: 10,
          sampled: false,
          targetIsKey: true,
        },
      };
    },
  };
}

export async function finished(started: AnalysisState): Promise<AnalysisState> {
  for (;;) {
    const state = await GetAnalysis(started.id);
    expectOk(state, "GetAnalysis");
    if (state.ok && state.data.status !== "running") {
      return state.data;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

export function jobOf(result: OpResult<AnalysisState>): AnalysisState {
  if (!result.ok) {
    throw new Error(`no job: ${JSON.stringify(result.error)}`);
  }
  return result.data;
}

export function profiled(): string[] {
  return calls.filter((call) => call.startsWith("Profile:"));
}

export async function analysed(schemas?: string[]): Promise<AnalysisState> {
  const started = await AnalyseDatabase({
    connection: "erp",
    module: MODULE,
    schemas,
  });
  if (!started.ok) {
    throw new Error(`AnalyseDatabase: ${JSON.stringify(started.error)}`);
  }
  return finished(started.data);
}

type EngineModule =
  typeof import("../../../../implementations/dms-builder/engine");

const ANALYSIS_MODULES = /dms-builder[\\/]engine[\\/](index|analysis-job)\.js$/;

/** The builder engine as a project restarted after the last analysis loads it: no analysis in memory. */
export async function restartedAnalysis(): Promise<EngineModule> {
  for (const file of Object.keys(require.cache)) {
    if (ANALYSIS_MODULES.test(file)) {
      delete require.cache[file];
    }
  }
  return import("../../../../implementations/dms-builder/engine");
}

/** Breaks the columns of every profile the project's analysis files keep. */
export function damageKeptProfiles(root: string): void {
  const folder = path.join(root, ".antelope", "dms-builder", "analysis");
  for (const name of fs.readdirSync(folder)) {
    const file = path.join(folder, name);
    fs.writeFileSync(
      file,
      fs
        .readFileSync(file, "utf8")
        .replaceAll('"columns":[', '"columns":"damaged","was":['),
    );
  }
}
