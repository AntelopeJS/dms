import { randomUUID } from "node:crypto";
import { type Db, MongoClient } from "mongodb";
import { ReplicaProcess } from "./replica-process";

const NO_PROVISIONING_HOLD_MS = 0;

export interface ReplicaSuite {
  db: () => Db;
  replicas: () => ReplicaProcess[];
  startReplica: (env?: Record<string, string>) => Promise<ReplicaProcess>;
}

export function useReplicaDatabase(
  prefix: string,
  defaultEnv: Record<string, string> = {},
): ReplicaSuite {
  let database = "";
  let mongo: MongoClient;
  let db: Db;
  let replicas: ReplicaProcess[] = [];

  beforeEach(async () => {
    database = `${prefix}-${randomUUID()}`;
    replicas = [];
    mongo = await MongoClient.connect(process.env.TEST_MONGO_URL ?? "");
    db = mongo.db(database);
  });

  afterEach(async () => {
    await Promise.all(replicas.map((replica) => replica.remove()));
    await db.dropDatabase();
    await mongo.close();
  });

  return {
    db: () => db,
    replicas: () => replicas,
    async startReplica(env: Record<string, string> = {}) {
      const replica = await ReplicaProcess.start(
        database,
        NO_PROVISIONING_HOLD_MS,
        { env: { ...defaultEnv, ...env } },
      );
      replicas.push(replica);
      await replica.started();
      return replica;
    },
  };
}
