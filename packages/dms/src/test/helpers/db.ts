import { expect } from "chai";
import {
  type Document,
  type Filter,
  type IndexDescriptionInfo,
  MongoClient,
} from "mongodb";

const PRESERVED_COLLECTION_PREFIXES = ["system.", "__antelope"];
const DMS_SCHEMA_DB = "dms-core";
const SYSTEM_DATABASES = new Set(["admin", "config", "local"]);

function getMongoUrl(): string {
  const url = process.env.TEST_MONGO_URL;
  if (!url) {
    throw new Error("TEST_MONGO_URL is not set - test harness must run setup");
  }
  return url;
}

let sharedClient: Promise<MongoClient> | undefined;

export function getClient(): Promise<MongoClient> {
  sharedClient ??= MongoClient.connect(getMongoUrl()).catch(
    (error: unknown) => {
      sharedClient = undefined;
      throw error;
    },
  );
  return sharedClient;
}

after(async () => {
  const client = sharedClient;
  sharedClient = undefined;
  if (client) await (await client).close();
});

function isPreserved(name: string): boolean {
  return PRESERVED_COLLECTION_PREFIXES.some((prefix) =>
    name.startsWith(prefix),
  );
}

export async function resetDatabase(): Promise<void> {
  const db = (await getClient()).db(DMS_SCHEMA_DB);
  const collections = await db.collections();
  await Promise.all(
    collections
      .filter((collection) => !isPreserved(collection.collectionName))
      .map((collection) => collection.deleteMany({})),
  );
}

type RawValue =
  | string
  | number
  | boolean
  | null
  | Date
  | RawValue[]
  | { [key: string]: RawValue };

interface RawDocument {
  [key: string]: RawValue;
}

export async function countRawDocuments(
  collectionName: string,
  filter: Filter<RawDocument> = {},
): Promise<number> {
  const client = await MongoClient.connect(getMongoUrl());
  try {
    const name = `${DMS_SCHEMA_DB}__${collectionName}`;
    if (!(await client.db(DMS_SCHEMA_DB).listCollections({ name }).hasNext())) {
      throw new Error(`Missing test collection: ${name}`);
    }
    return await client
      .db(DMS_SCHEMA_DB)
      .collection(name)
      .countDocuments(filter);
  } finally {
    await client.close();
  }
}

export async function listRawIndexes(
  collectionName: string,
): Promise<Record<string, IndexDescriptionInfo["key"]>> {
  const client = await MongoClient.connect(getMongoUrl());
  try {
    const indexes = await client
      .db(DMS_SCHEMA_DB)
      .collection(`${DMS_SCHEMA_DB}__${collectionName}`)
      .indexes();
    return Object.fromEntries(
      indexes.map((index) => [index.name ?? "", index.key]),
    );
  } finally {
    await client.close();
  }
}

function fieldsNaming(row: Document, needles: string[]): string[] {
  return Object.keys(row).filter((field) => {
    const text = JSON.stringify(row[field])?.toLowerCase() ?? "";
    return needles.some((needle) => text.includes(needle.toLowerCase()));
  });
}

/** `<table>.<field>` of every stored value that holds one of `needles`, whatever its case, over every database of the DMS. */
export async function rawFieldsNaming(needles: string[]): Promise<string[]> {
  const client = await getClient();
  const found = new Set<string>();
  const { databases } = await client.db().admin().listDatabases();
  for (const { name } of databases) {
    if (SYSTEM_DATABASES.has(name)) continue;
    for (const collection of await client.db(name).collections()) {
      const table = collection.collectionName.split("__").at(-1);
      for await (const row of collection.find()) {
        for (const field of fieldsNaming(row, needles)) {
          found.add(`${table}.${field}`);
        }
      }
    }
  }
  return [...found].sort();
}

/** Removes a field from every document of a raw collection, as a row the database never filled in. */
export async function unsetRawField(
  collectionName: string,
  field: string,
): Promise<void> {
  const client = await MongoClient.connect(getMongoUrl());
  try {
    await client
      .db(DMS_SCHEMA_DB)
      .collection(`${DMS_SCHEMA_DB}__${collectionName}`)
      .updateMany({}, { $unset: { [field]: "" } });
  } finally {
    await client.close();
  }
}

const ERASURE_DEADLINE_MS = 15_000;
const ERASURE_POLL_MS = 50;

/** Polls until `holds` becomes true, failing with `what` after 15 s. */
export async function until(
  what: string,
  holds: () => Promise<boolean> | boolean,
): Promise<void> {
  const deadline = Date.now() + ERASURE_DEADLINE_MS;
  while (!(await holds())) {
    if (Date.now() > deadline) {
      expect.fail(`${what}: not within ${ERASURE_DEADLINE_MS} ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, ERASURE_POLL_MS));
  }
}

/** Waits until no deletion has a handler left to run, those run after its answer included. */
export async function erasuresEnded(): Promise<void> {
  const deadline = Date.now() + ERASURE_DEADLINE_MS;
  while ((await countRawDocuments("user_erasures")) > 0) {
    if (Date.now() > deadline) throw new Error("an erasure did not end");
    await new Promise((resolve) => setTimeout(resolve, ERASURE_POLL_MS));
  }
}
