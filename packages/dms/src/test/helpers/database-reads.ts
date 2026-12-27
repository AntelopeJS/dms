import { type Db, MongoClient } from "mongodb";

const PROFILE_ALL = 2;
const PROFILE_OFF = 0;
const READ_OPERATIONS = ["query", "command"];
/** The reads and the later batches of their cursors, which count the rows after the first batch. */
export const READ_OPERATIONS_AND_BATCHES = [...READ_OPERATIONS, "getmore"];
const PROFILER_COLLECTION = "system.profile";
const DMS_TABLE_NAMESPACE = "__[a-z_]+$";

export interface DatabaseRead {
  table: string;
  commandJson: string;
  examined: number;
  returned: number;
}

export async function withDatabases<T>(
  use: (all: Db[]) => Promise<T>,
): Promise<T> {
  const url = process.env.TEST_MONGO_URL;
  if (!url) throw new Error("TEST_MONGO_URL is not set");
  const client = await MongoClient.connect(url);
  try {
    const { databases } = await client.db().admin().listDatabases();
    return await use(databases.map(({ name }) => client.db(name)));
  } finally {
    await client.close();
  }
}

export async function databaseReads(
  work: () => Promise<void>,
  operationKinds: string[] = READ_OPERATIONS,
): Promise<DatabaseRead[]> {
  return withDatabases(async (all) => {
    const profile = (level: number) =>
      Promise.all(all.map((db) => db.command({ profile: level })));
    const since = new Date();
    await profile(PROFILE_ALL);
    try {
      await work();
    } finally {
      await profile(PROFILE_OFF);
    }
    const operations = await Promise.all(
      all.map((db) =>
        db
          .collection(PROFILER_COLLECTION)
          .find({
            ns: { $regex: DMS_TABLE_NAMESPACE },
            op: { $in: operationKinds },
            ts: { $gte: since },
          })
          .toArray(),
      ),
    );
    return operations
      .flat()
      .map(
        ({
          ns,
          command,
          docsExamined = 0,
          keysExamined = 0,
          nreturned = 0,
        }) => ({
          table: String(ns).split("__").at(-1) ?? "",
          commandJson: JSON.stringify(command),
          examined: Number(docsExamined) + Number(keysExamined),
          returned: Number(nreturned),
        }),
      );
  });
}
