import { ownModuleId } from "./own-connections";
import { randomUUID } from "node:crypto";
import type {
  CatalogInfo,
  Measure,
  RelationDescription,
  RelationProfile,
  RelationSummary,
} from "@antelopejs/interface-database-catalog";
import type {
  AnalyseDatabaseInput,
  AnalysisProgress,
  AnalysisState,
  MappingProposal,
  OpenItem,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import { AnalysisStore } from "./analysis-cache";
import { impliedReferenceChecks, proposeMapping } from "./analysis";
import { type ReferenceTarget, referenceTarget } from "./analysis-fields";
import { type ImpliedReference, relationName } from "./analysis-input";
import { type CatalogConnection, catalogOf } from "./catalog-connection";
import { boundModulesSentence } from "./database-connection";
import { excludedRelationsOf } from "./mapped-modules";
import { targetModule } from "./modules";
import { invalidConfig, notFound } from "./ops";
import { mappedRecordsOf } from "./resource-index";
import { runInBatches } from "../../../utils/run-in-batches/index";

const DESCRIBE_BATCH = 20;
/** Above this many relations to profile, the analysis asks which schemas matter first. */
const PROFILE_LIMIT = 200;
/** How many profiles, or reference checks, run on the catalog at once. */
const MEASURE_CONCURRENCY = 4;

const jobs = new Map<string, AnalysisState>();
/** Each connection's latest job, by id: the running one, or else the last to finish. */
const latestByConnection = new Map<string, string>();

function jobOf(connection: string): AnalysisState | undefined {
  const id = latestByConnection.get(connection);
  return id === undefined ? undefined : jobs.get(id);
}

function emptyProgress(): AnalysisProgress {
  return { relations: 0, described: 0, toProfile: 0, profiled: 0, timeouts: 0 };
}

async function describeAll(
  catalog: CatalogConnection,
  relations: string[],
  progress: AnalysisProgress,
): Promise<RelationDescription[]> {
  const described: RelationDescription[] = [];
  for (let start = 0; start < relations.length; start += DESCRIBE_BATCH) {
    const batch = relations.slice(start, start + DESCRIBE_BATCH);
    described.push(...(await catalog.DescribeRelations(batch)));
    progress.described = described.length;
  }
  return described;
}

/** The code a catalog answers for a measure over no value, which measuring again does not change. */
const EMPTY_MEASURE = "empty";

type TakenMeasure = Measure<number | object>;

/** Whether a measure stands while the catalog is unchanged: one that timed out or failed is taken again. */
function isSettled(measure: TakenMeasure): boolean {
  return (
    measure.status === "ok" ||
    (measure.status === "error" && measure.code === EMPTY_MEASURE)
  );
}

function measuresOf(profile: RelationProfile): TakenMeasure[] {
  return [
    profile.rows,
    ...profile.columns.flatMap((column) => [
      column.nulls,
      column.distinct,
      column.range,
      column.months,
      column.categories,
      column.length,
    ]),
    ...profile.references.map((reference) => reference.fanOut),
  ].filter((measure) => measure !== undefined);
}

async function profileAll(
  catalog: CatalogConnection,
  relations: string[],
  progress: AnalysisProgress,
  store: AnalysisStore,
): Promise<RelationProfile[]> {
  progress.toProfile = relations.length;
  const profiles: RelationProfile[] = [];
  await runInBatches(
    relations.map((relation, index) => ({ relation, index })),
    MEASURE_CONCURRENCY,
    async ({ relation, index }) => {
      const kept = store.profile(relation);
      if (kept) {
        profiles[index] = kept;
      } else {
        const profile = await catalog.Profile({ relation });
        profiles[index] = profile;
        const measures = measuresOf(profile);
        progress.timeouts += measures.filter(
          ({ status }) => status === "timeout",
        ).length;
        if (measures.every(isSettled)) {
          store.keepProfile(relation, profile);
        }
      }
      progress.profiled += 1;
    },
  );
  return profiles;
}

async function checkReferences(
  catalog: CatalogConnection,
  descriptions: RelationDescription[],
  settled: Settled,
  progress: AnalysisProgress,
  store: AnalysisStore,
): Promise<ImpliedReference[]> {
  const checks = impliedReferenceChecks(descriptions).filter(
    (check) => !settled.mapped.has(check.from.relation),
  );
  const checked: ImpliedReference[] = [];
  await runInBatches(
    checks.map((check, index) => ({ check, index })),
    MEASURE_CONCURRENCY,
    async ({ check, index }) => {
      const kept = store.reference(check);
      const match = kept ?? (await catalog.CheckReference(check));
      if (!kept && isSettled(match)) {
        store.keepReference(check, match);
      }
      if (match.status === "timeout") progress.timeouts += 1;
      checked[index] = { ...check, match };
    },
  );
  return checked;
}

/** The relations the module has settled already: mapped, or decided against. */
interface Settled {
  mapped: Map<string, boolean>;
  excluded: Set<string>;
}

function settledIn(module: string): Settled {
  const mapped = new Map(
    [...mappedRecordsOf(module)].map(([relation, record]) => [
      relation,
      record.routes === undefined || record.routes.length > 0,
    ]),
  );
  return {
    mapped,
    excluded: new Set(Object.keys(excludedRelationsOf(module))),
  };
}

function readKey(
  input: AnalyseDatabaseInput,
  settled: Settled,
  info: CatalogInfo,
  summaries: RelationSummary[],
  described: RelationDescription[],
): string {
  return JSON.stringify({
    module: input.module,
    schemas: input.schemas,
    mapped: [...settled.mapped].sort(([a], [b]) => a.localeCompare(b)),
    excluded: [...settled.excluded].sort(),
    info,
    summaries,
    described,
  });
}

function mappedTargets(
  descriptions: RelationDescription[],
  settled: Settled,
): Record<string, ReferenceTarget> {
  return Object.fromEntries(
    descriptions
      .filter((description) => settled.mapped.has(relationName(description)))
      .map((description) => [
        relationName(description),
        referenceTarget(
          description,
          settled.mapped.get(relationName(description)) ?? false,
        ),
      ]),
  );
}

function schemasQuestion(
  input: AnalyseDatabaseInput,
  pending: RelationSummary[],
): OpenItem {
  const counts = new Map<string, number>();
  for (const summary of pending) {
    counts.set(summary.schema, (counts.get(summary.schema) ?? 0) + 1);
  }
  return {
    id: `schemas:${input.connection}`,
    kind: "schemas",
    question: `The database has ${pending.length} tables, more than one analysis reads at once, so none were read yet. Pick the schemas to analyse.`,
    options: [...counts].map(([schema, count]) => ({
      value: schema,
      title: `${schema} (${count})`,
    })),
    proposed: null,
  };
}

/** The relations mapped in the schemas the analysis leaves out: its columns may still point at them. */
async function mappedElsewhere(
  { schemas }: AnalyseDatabaseInput,
  catalog: CatalogConnection,
  settled: Settled,
): Promise<string[]> {
  if (!schemas || settled.mapped.size === 0) {
    return [];
  }
  return (await catalog.ListRelations())
    .filter((summary) => !schemas.includes(summary.schema))
    .map(relationName)
    .filter((relation) => settled.mapped.has(relation));
}

async function analyse(
  input: AnalyseDatabaseInput,
  catalog: CatalogConnection,
  progress: AnalysisProgress,
): Promise<MappingProposal> {
  const settled = settledIn(input.module);
  const info = await catalog.Info();
  const summaries = await catalog.ListRelations(input.schemas);
  const pending = summaries.filter(
    (summary) =>
      !settled.mapped.has(relationName(summary)) &&
      !settled.excluded.has(relationName(summary)),
  );
  progress.relations = pending.length;
  const mappable = pending.filter((summary) => !summary.unmappable);
  const base = { connection: input.connection, module: input.module, info };
  if (!input.schemas && mappable.length > PROFILE_LIMIT) {
    const proposal = proposeMapping({
      ...base,
      summaries: [],
      descriptions: [],
      profiles: [],
      references: [],
      mapped: {},
    });
    return { ...proposal, open: [schemasQuestion(input, mappable)] };
  }
  const elsewhere = await mappedElsewhere(input, catalog, settled);
  const toDescribe = [
    ...mappable.map(relationName),
    ...summaries
      .map(relationName)
      .filter((relation) => settled.mapped.has(relation)),
    ...elsewhere,
  ];
  const described = await describeAll(catalog, toDescribe, progress);
  const store = AnalysisStore.load(
    input.connection,
    readKey(input, settled, info, summaries, described),
  );
  try {
    const descriptions = described.filter(
      (description) => !settled.mapped.has(relationName(description)),
    );
    const profiles = await profileAll(
      catalog,
      descriptions.map(relationName),
      progress,
      store,
    );
    const proposal = proposeMapping({
      ...base,
      summaries: pending,
      descriptions,
      profiles,
      references: await checkReferences(
        catalog,
        described,
        settled,
        progress,
        store,
      ),
      mapped: mappedTargets(described, settled),
    });
    return {
      ...proposal,
      mapped: proposal.mapped.filter(
        (relation) => !elsewhere.includes(relation),
      ),
    };
  } finally {
    store.save();
  }
}

function run(
  job: AnalysisState,
  input: AnalyseDatabaseInput,
  catalog: CatalogConnection,
): void {
  analyse(input, catalog, job.progress).then(
    (proposal) => {
      job.status = "done";
      job.proposal = proposal;
    },
    (error: unknown) => {
      job.status = "failed";
      job.error = error instanceof Error ? error.message : String(error);
    },
  );
}

function snapshot(job: AnalysisState): OpResult<AnalysisState> {
  return {
    ok: true,
    data: { ...job, progress: { ...job.progress } },
    changes: [],
  };
}

/**
 * Starts an analysis of one of the builder's connections, or answers the one running on it. A
 * finished job is replaced by the next one on its connection, which reads the catalog again and
 * reuses the measures kept in the project's `.antelope` folder, across restarts, while the
 * module's mapping, the schemas and the catalog's relations and descriptions are unchanged. A
 * measure that timed out or failed is not kept: the next analysis measures it again.
 */
export function startAnalysis(
  input: AnalyseDatabaseInput,
): OpResult<AnalysisState> {
  const catalog = catalogOf(input.connection);
  if (!catalog) {
    return invalidConfig<AnalysisState>(
      `${ownModuleId()} has no catalog connection "${input.connection}"; declare one in its importOverrides`,
    );
  }
  const module = targetModule(input.module);
  if (!module || module.isProject) {
    return invalidConfig<AnalysisState>(
      `analyse for a local module bound to the database, not ${module ? "the project's own" : `unknown module "${input.module}"`}: ${boundModulesSentence(input.connection)}`,
    );
  }
  const current = jobOf(input.connection);
  if (current?.status === "running") {
    return snapshot(current);
  }
  if (current) {
    jobs.delete(current.id);
  }
  const job: AnalysisState = {
    id: randomUUID(),
    connection: input.connection,
    status: "running",
    progress: emptyProgress(),
  };
  jobs.set(job.id, job);
  latestByConnection.set(job.connection, job.id);
  run(job, input, catalog);
  return snapshot(job);
}

export function analysisState(id: string): OpResult<AnalysisState> {
  const job = jobs.get(id);
  return job ? snapshot(job) : notFound<AnalysisState>(id);
}

/** The latest analysis of a connection: the running one, or else the last to finish. */
export function latestAnalysis(connection: string): OpResult<AnalysisState> {
  const job = jobOf(connection);
  return job ? snapshot(job) : notFound<AnalysisState>(connection);
}
