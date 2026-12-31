/** The engines a mockup's new database may be, by the name the builder routes take. */
export const DATABASE_ENGINES = [
  "postgres",
  "mysql",
  "mongodb",
  "rethinkdb",
] as const;

export type DatabaseEngine = (typeof DATABASE_ENGINES)[number];

/** What is known of an engine. */
interface EngineSpec {
  label: string;
  port: string;
  /** The URL schemes the engine's URLs have, with their colon. */
  schemes: readonly string[];
  /** The raw-client interface the driver implements, which core must never offer from it. */
  rawInterface?: string;
  /** Whether the driver reads the database from a variable of its own, beside the URL. */
  separateDatabase: boolean;
}

export const ENGINES: Record<DatabaseEngine, EngineSpec> = {
  postgres: {
    label: "PostgreSQL",
    port: "5432",
    schemes: ["postgres:", "postgresql:"],
    separateDatabase: false,
  },
  mysql: {
    label: "MySQL / MariaDB",
    port: "3306",
    schemes: ["mysql:"],
    separateDatabase: false,
  },
  mongodb: {
    label: "MongoDB",
    port: "27017",
    schemes: ["mongodb:", "mongodb+srv:"],
    rawInterface: "@antelopejs/interface-mongodb",
    separateDatabase: true,
  },
  rethinkdb: {
    label: "RethinkDB",
    port: "28015",
    schemes: ["rethinkdb:"],
    rawInterface: "@antelopejs/interface-rethinkdb",
    separateDatabase: false,
  },
};

/** The engine whose URLs have this scheme (`postgres`, or `postgres:`), or `undefined`. */
export function engineOfScheme(scheme: string): DatabaseEngine | undefined {
  const protocol = scheme.endsWith(":") ? scheme : `${scheme}:`;
  return DATABASE_ENGINES.find((engine) =>
    ENGINES[engine].schemes.includes(protocol),
  );
}

/** The engine of a connection the project lists, by the name its catalog gives it: MariaDB has its own there. */
export function engineListed(name: string): DatabaseEngine | undefined {
  return name === "mariadb" ? "mysql" : engineOfScheme(name);
}
