import { arrayOf, decode, isString, objectOf } from "./json.mjs";
import {
  importFrom,
  isCallable,
  isConstructor,
  isObjectLike,
} from "./mongo.mjs";

const isSchemas = objectOf({ rows: arrayOf(objectOf({ name: isString })) });

/**
 * @param {string} url The URL of a run's database server
 * @returns {boolean} True for a PostgreSQL server
 */
export function isPostgres(url) {
  return /^postgres(ql)?:/u.test(url);
}

/**
 * @param {unknown} value
 * @returns {value is Record<"connect" | "query" | "end", import("./mongo.mjs").Callable>} True for a client of `pg`
 */
function isClient(value) {
  return (
    isObjectLike(value) &&
    "connect" in value &&
    isCallable(value.connect) &&
    "query" in value &&
    isCallable(value.query) &&
    "end" in value &&
    isCallable(value.end)
  );
}

/**
 * Drops every schema whose name starts with the run's prefix.
 *
 * @param {string} url The server URL
 * @param {string} prefix The run's database prefix, `verify_<run id>`
 * @param {string[]} from Folders to resolve `pg` from
 * @returns {Promise<string[]>} One line per dropped schema
 */
export async function dropRunSchemas(url, prefix, from) {
  const { Client } = await importFrom("pg", from);
  const client = isConstructor(Client)
    ? new Client({ connectionString: url })
    : undefined;
  if (!isClient(client)) throw new TypeError("pg exports no Client");
  try {
    await client.connect();
    const { rows } = decode(
      isSchemas,
      await client.query(
        "SELECT quote_ident(nspname) AS name FROM pg_namespace WHERE starts_with(nspname::text, $1)",
        [prefix],
      ),
      "pg_namespace",
      "a list of schemas",
    );
    for (const { name } of rows)
      await client.query(`DROP SCHEMA ${name} CASCADE`);
    return rows.map(({ name }) => `dropped schema ${name}`);
  } finally {
    await client.end();
  }
}
