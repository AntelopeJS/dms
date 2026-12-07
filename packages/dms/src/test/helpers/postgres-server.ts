import { Client } from "pg";
import {
  type Container,
  removeContainer,
  secretOf,
  startContainer,
  waitFor,
} from "../unit/builder/helpers/database-servers";

const POSTGRES_PORT = 5432;
const ADMIN_SECRET = secretOf("admin");

/**
 * Starts a PostgreSQL server for the suite that calls it and removes it after the suite.
 *
 * @returns The connection string of its `postgres` database, once the server answers
 */
export function usePostgres(): () => string {
  let server: Container | undefined;
  let url: string | undefined;
  before(async () => {
    server = await startContainer("postgres:18", POSTGRES_PORT, [
      "-e",
      `POSTGRES_PASSWORD=${ADMIN_SECRET}`,
    ]);
    const address = `postgres://postgres:${ADMIN_SECRET}@127.0.0.1:${server.port}/postgres`;
    await waitFor("PostgreSQL", async () => {
      try {
        const client = new Client({ connectionString: address });
        await client.connect();
        await client.end();
        return true;
      } catch {
        return false;
      }
    });
    url = address;
  });
  after(async () => {
    await removeContainer(server);
  });
  return () => {
    if (url === undefined) throw new Error("PostgreSQL has not started");
    return url;
  };
}
