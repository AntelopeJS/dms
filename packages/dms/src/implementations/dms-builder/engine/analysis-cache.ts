import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Logging } from "@antelopejs/interface-core/logging";
import type {
  Measure,
  ReferenceCheck,
  ReferenceMatch,
  RelationProfile,
} from "@antelopejs/interface-database-catalog";
import { z } from "zod";
import { writeFileAtomically } from "./atomic-write";
import { resolveProjectRoot } from "./project";

const STORE_VERSION = 1;

function measureOf<T extends z.ZodType>(value: T) {
  return z.discriminatedUnion("status", [
    z.object({ status: z.literal("ok"), value }),
    z.object({ status: z.literal("timeout") }),
    z.object({ status: z.literal("error"), code: z.string() }),
  ]);
}

const ReferenceSchema = z.object({
  name: z.string(),
  from: z.object({ relation: z.string(), columns: z.array(z.string()) }),
  to: z.object({ relation: z.string(), columns: z.array(z.string()) }),
});

const RelationProfileSchema = z.object({
  relation: z.string(),
  rows: measureOf(z.object({ rows: z.number(), exact: z.boolean() })),
  sample: z.object({ percent: z.number(), rows: z.number() }).nullable(),
  columns: z.array(
    z.object({
      name: z.string(),
      nulls: measureOf(z.number()).optional(),
      distinct: measureOf(z.number()).optional(),
      range: measureOf(
        z.object({
          min: z.union([z.number(), z.string()]),
          max: z.union([z.number(), z.string()]),
        }),
      ).optional(),
      months: measureOf(
        z.array(z.object({ month: z.string(), rows: z.number() })),
      ).optional(),
      categories: measureOf(
        z.object({
          values: z.array(
            z.object({
              value: z.union([z.string(), z.number(), z.boolean()]),
              rows: z.number(),
            }),
          ),
          other: z.number(),
        }),
      ).optional(),
      length: measureOf(
        z.object({ min: z.number(), avg: z.number(), max: z.number() }),
      ).optional(),
      traits: z.array(
        z.enum([
          "enum-like",
          "identifier-like",
          "label-candidate",
          "time-axis",
          "measure",
        ]),
      ),
    }),
  ),
  references: z.array(
    z.object({
      reference: ReferenceSchema,
      fanOut: measureOf(
        z.object({
          average: z.number(),
          max: z.number(),
          parentsWithoutChildren: z.number(),
        }),
      ),
    }),
  ),
  inbound: z.array(
    z.object({
      reference: ReferenceSchema,
      estimatedRows: z.number().nullable(),
    }),
  ),
}) satisfies z.ZodType<RelationProfile>;

const ReferenceMatchSchema = measureOf(
  z.object({
    containment: z.number(),
    checkedRows: z.number(),
    sampled: z.boolean(),
    targetIsKey: z.boolean(),
  }),
) satisfies z.ZodType<Measure<ReferenceMatch>>;

/** The measures of one analysis, as the file keeps them. */
const StoredMeasuresSchema = z.object({
  version: z.literal(STORE_VERSION),
  read: z.string(),
  profiles: z.record(z.string(), RelationProfileSchema),
  references: z.record(z.string(), ReferenceMatchSchema),
});

type StoredMeasures = z.infer<typeof StoredMeasuresSchema>;

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function checkKey(check: ReferenceCheck): string {
  return JSON.stringify([
    check.from.relation,
    check.from.column,
    check.to.relation,
    check.to.column,
  ]);
}

/** The measures a file kept for one read, by relation and by check. */
interface Kept {
  profiles: Map<string, RelationProfile>;
  references: Map<string, Measure<ReferenceMatch>>;
}

function storedIn(file: string): StoredMeasures | undefined {
  try {
    return StoredMeasuresSchema.parse(
      JSON.parse(fs.readFileSync(file, "utf8")),
    );
  } catch {
    return undefined;
  }
}

function readStored(file: string, read: string): Kept {
  const stored = storedIn(file);
  if (!stored || stored.read !== read) {
    return { profiles: new Map(), references: new Map() };
  }
  return {
    profiles: new Map(Object.entries(stored.profiles)),
    references: new Map(Object.entries(stored.references)),
  };
}

/**
 * The measures one connection's analysis made under one read of the catalog, kept in a file of the
 * project's `.antelope` folder so a restarted project measures nothing it measured already. A
 * file written for another read, another version, or damaged, holds nothing for this one.
 */
export class AnalysisStore {
  private constructor(
    private readonly file: string,
    private readonly read: string,
    private readonly profiles: Map<string, RelationProfile>,
    private readonly references: Map<string, Measure<ReferenceMatch>>,
  ) {}

  /** Loads what the connection's file kept for `read`: the key of everything the analysis is computed from. */
  static load(connection: string, read: string): AnalysisStore {
    const file = path.join(
      resolveProjectRoot(),
      ".antelope",
      "dms-builder",
      "analysis",
      `${sha256(connection)}.json`,
    );
    const digest = sha256(read);
    const { profiles, references } = readStored(file, digest);
    return new AnalysisStore(file, digest, profiles, references);
  }

  profile(relation: string): RelationProfile | undefined {
    return this.profiles.get(relation);
  }

  keepProfile(relation: string, profile: RelationProfile): void {
    this.profiles.set(relation, profile);
  }

  reference(check: ReferenceCheck): Measure<ReferenceMatch> | undefined {
    return this.references.get(checkKey(check));
  }

  keepReference(check: ReferenceCheck, match: Measure<ReferenceMatch>): void {
    this.references.set(checkKey(check), match);
  }

  /** Writes the store, and only warns when the project folder cannot take it: an analysis never fails on its cache. */
  save(): void {
    const stored: StoredMeasures = {
      version: STORE_VERSION,
      read: this.read,
      profiles: Object.fromEntries(this.profiles),
      references: Object.fromEntries(this.references),
    };
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      writeFileAtomically(this.file, Buffer.from(JSON.stringify(stored)));
    } catch (error) {
      Logging.Warn(
        `[DMS] the schema analysis could not keep its measures in ${this.file}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
