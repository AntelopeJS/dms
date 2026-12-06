import { z } from "zod";
import {
  type Json,
  type JsonObject,
  jsonObjectSchema,
  jsonPointer,
  jsonSchema,
} from "./json";
import type {
  MockupEntityField,
  MockupEntityState,
  MockupFieldType,
  MockupIssue,
  MockupSpec,
  MockupSpecEntity,
  MockupSpecEntityField,
} from "./model";
import { TENANT_ID_FIELD } from "./tenant-rows";
import { userText } from "./warning-text";

/** The key of a fixture value that points at an entity. */
export const ENTITY_KEY = "entity";

/** The key of every row of an entity. */
const ID_FIELD = "id";

/** The `id` field of an entity that declares none. */
const IMPLIED_ID: MockupSpecEntityField = { type: "string" };

/** The `tenantId` field of a tenant-scoped entity that declares none. */
const IMPLIED_TENANT_ID: MockupSpecEntityField = { type: "string" };

/**
 * A fixture value `{ "entity": <name>, "rows": [...] }`: the rows of the
 * entity `entity` names, which the fixture answers as if it were the array.
 */
export const entityFixtureSchema = z
  .object({ [ENTITY_KEY]: z.string(), rows: z.array(jsonObjectSchema) })
  .strict();

const objectSchema = z.record(z.string(), z.unknown());

/**
 * Whether `value` is an object that holds {@link ENTITY_KEY} and `rows`,
 * well-formed or not. A record with an `entity` field and no `rows` stays a
 * plain fixture.
 */
export function holdsEntity(value: Json): boolean {
  const object = objectSchema.safeParse(value);
  return (
    object.success &&
    Object.hasOwn(object.data, ENTITY_KEY) &&
    Object.hasOwn(object.data, "rows")
  );
}

/** The rows a well-formed entity fixture answers; undefined when `value` is not one. */
export function entityRows(value: Json): JsonObject[] | undefined {
  const parsed = entityFixtureSchema.safeParse(value);
  return parsed.success ? parsed.data.rows : undefined;
}

/** An entity fixture of a spec page, where it is. */
export interface PointingFixture {
  /** The index of its page in the spec's `pages`. */
  index: number;
  pageId: string;
  key: string;
  entity: string;
  rows: JsonObject[];
}

/** The entity fixtures of `spec`, pages in spec order, then fixture keys in order. */
export function pointingFixtures(spec: MockupSpec): PointingFixture[] {
  return spec.pages.flatMap((page, index) =>
    Object.entries(page.fixtures ?? {}).flatMap(([key, value]) => {
      const read = entityFixtureSchema.safeParse(value);
      return read.success
        ? [{ index, pageId: page.id, key, ...read.data }]
        : [];
    }),
  );
}

/** The id of `row`, as text; undefined when it has none a row can be told apart by. */
function idOf(row: JsonObject): string | undefined {
  const id = z.union([z.string(), z.number()]).safeParse(row[ID_FIELD]);
  return id.success ? String(id.data) : undefined;
}

function fieldOf(
  name: string,
  field: MockupSpecEntityField,
): MockupEntityField {
  return { name, ...field };
}

/**
 * `id` first, declared or implied, then, for a tenant-scoped entity that does
 * not declare it, the implied `tenantId`, then the declared fields in spec
 * order.
 */
function fieldsOf({
  fields,
  tenantScoped,
}: MockupSpecEntity): MockupEntityField[] {
  const { id = IMPLIED_ID, ...declared } = fields;
  const implied =
    tenantScoped === true && !Object.hasOwn(declared, TENANT_ID_FIELD)
      ? [fieldOf(TENANT_ID_FIELD, IMPLIED_TENANT_ID)]
      : [];
  return [
    fieldOf(ID_FIELD, id),
    ...implied,
    ...Object.entries(declared).map(([name, field]) => fieldOf(name, field)),
  ];
}

/** `rows` without any row whose `id` an earlier row has. */
function dedupedById(rows: readonly JsonObject[]): JsonObject[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const id = idOf(row);
    if (id === undefined) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/**
 * The entities of `spec` as the viewer draws them, in spec order: their
 * fields, the rows of the fixtures that point at them and the pages holding
 * those. Undefined when the spec has no entity.
 */
export function compileEntities(
  spec: MockupSpec,
): MockupEntityState[] | undefined {
  const entities = Object.entries(spec.entities ?? {});
  if (entities.length === 0) return undefined;
  const fixtures = pointingFixtures(spec);
  return entities.map(([name, entity]) => {
    const pointing = fixtures.filter((fixture) => fixture.entity === name);
    const state: MockupEntityState = {
      name,
      fields: fieldsOf(entity),
      rows: dedupedById(pointing.flatMap((fixture) => fixture.rows)),
      pages: [...new Set(pointing.map((fixture) => fixture.pageId))],
    };
    if (entity.tenantScoped === true) state.tenantScoped = true;
    return state;
  });
}

/** The ids of the rows of each entity that has some, over every fixture pointing at it. */
type KnownIds = ReadonlyMap<string, ReadonlySet<string>>;

const MAX_SHOWN = 60;

/** `value` as a message shows it: its JSON, cut when long. */
function shown(value: Json): string {
  const text = JSON.stringify(value);
  return text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}…` : text;
}

/** The value a schema of {@link VALUE_SCHEMAS} refuses: the JSON it was given. */
function refused(issue: { input?: unknown }): Json {
  return jsonSchema.parse(issue.input);
}

/** The message of a value that is not `what`: what was expected, and what came. */
function refusing(what: string) {
  return {
    error: (issue: { input?: unknown }) =>
      `expected ${what}, got ${shown(refused(issue))}`,
  };
}

/** A string that `accepts`, refused as not `what`. */
function text(what: string, accepts: (value: string) => boolean = () => true) {
  return z.string(refusing(what)).refine(accepts, refusing(what));
}

const finiteNumber = () =>
  z
    .number(refusing("a finite number"))
    .refine(Number.isFinite, refusing("a finite number"));

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The schema the values of a field of each type match; `null` is never checked, any field may be empty. */
const VALUE_SCHEMAS: Record<
  MockupFieldType,
  (field: MockupEntityField, known: KnownIds) => z.ZodType
> = {
  string: () => text("a string"),
  number: finiteNumber,
  price: finiteNumber,
  boolean: () => z.boolean(refusing("true or false")),
  date: () =>
    text(
      "a date string, as Date.parse reads it",
      (value) => !Number.isNaN(Date.parse(value)),
    ),
  email: () => text("an email address", (value) => EMAIL_PATTERN.test(value)),
  url: () =>
    text('an absolute URL, such as "https://example.com"', (value) =>
      URL.canParse(value),
    ),
  enum: ({ values = [] }) =>
    text(`one of ${values.map(shown).join(", ")}`, (value) =>
      values.includes(value),
    ),
  ref: ({ to }, known) => {
    const ids = to === undefined ? undefined : known.get(to);
    return z
      .union([z.string(), z.number()], refusing("a string or number"))
      .refine((id) => !ids || ids.has(String(id)), {
        error: (issue) => `no row of ${to} has the id ${shown(refused(issue))}`,
      });
  },
};

/** What is wrong with `value` as `schema` reads it, or undefined when it takes it. */
function complaintAbout(value: Json, schema: z.ZodType): string | undefined {
  const read = schema.safeParse(value);
  return read.success ? undefined : read.error.issues.at(0)?.message;
}

/** The ids of the rows of every entity of `entities` the `fixtures` point at, for the entities that have rows. */
function knownIds(
  entities: ReadonlyMap<string, MockupSpecEntity>,
  fixtures: readonly PointingFixture[],
): KnownIds {
  const ids = new Map<string, Set<string>>();
  for (const { entity, rows } of fixtures) {
    if (!entities.has(entity) || rows.length === 0) continue;
    const held = ids.get(entity) ?? new Set<string>();
    for (const row of rows) {
      const id = idOf(row);
      if (id !== undefined) held.add(id);
    }
    ids.set(entity, held);
  }
  return ids;
}

function unknownEntity(
  name: string,
  entities: ReadonlyMap<string, MockupSpecEntity>,
): string {
  const known = entities.size
    ? `the entities are ${[...entities.keys()].join(", ")}`
    : "the spec has no entities";
  return `no entity is named "${name}": ${known}`;
}

function rowIssues(
  fixture: PointingFixture,
  fields: readonly MockupEntityField[],
  known: KnownIds,
): MockupIssue[] {
  const checks = new Map(
    fields.map((field) => [
      field.name,
      { type: field.type, schema: VALUE_SCHEMAS[field.type](field, known) },
    ]),
  );
  return fixture.rows.flatMap((row, at) =>
    Object.entries(row).flatMap(([name, value]): MockupIssue[] => {
      const path = jsonPointer([
        "pages",
        fixture.index,
        "fixtures",
        fixture.key,
        "rows",
        at,
        name,
      ]);
      const check = checks.get(name);
      if (!check) {
        return [
          {
            path,
            message: `the entity "${fixture.entity}" has no field "${name}": its fields are ${fields.map((declared) => declared.name).join(", ")}`,
            ...userText(
              `Unknown field "${name}"`,
              "Declare it on the entity, or remove it",
            ),
          },
        ];
      }
      if (value === null) return [];
      const problem = complaintAbout(value, check.schema);
      return problem
        ? [
            {
              path,
              message: `${name} (${check.type}): ${problem}`,
              ...userText(
                `Wrong value for "${name}"`,
                `Write a ${check.type} value`,
              ),
            },
          ]
        : [];
    }),
  );
}

/**
 * What is wrong in the entities of `spec` and the fixtures pointing at them,
 * each at its pointer: a `ref` to no entity, a fixture of no entity, a row
 * field its entity does not declare, and a row value its field's type
 * refuses. A `ref` also refuses an id no row of its target has, once the
 * target has rows. The spec still draws, as for the options of a read-only
 * connection.
 */
export function entityIssues(spec: MockupSpec): MockupIssue[] {
  const entities = new Map(Object.entries(spec.entities ?? {}));
  const fixtures = pointingFixtures(spec);
  const known = knownIds(entities, fixtures);
  const refIssues = [...entities].flatMap(([name, entity]) =>
    Object.entries(entity.fields).flatMap(([field, declared]): MockupIssue[] =>
      declared.type === "ref" && !entities.has(declared.to)
        ? [
            {
              path: jsonPointer(["entities", name, "fields", field, "to"]),
              message: unknownEntity(declared.to, entities),
              ...userText(
                `Unknown entity "${declared.to}"`,
                "Declare the entity, or point to another",
              ),
            },
          ]
        : [],
    ),
  );
  const fixtureIssues = fixtures.flatMap((fixture): MockupIssue[] => {
    const entity = entities.get(fixture.entity);
    if (!entity) {
      return [
        {
          path: jsonPointer([
            "pages",
            fixture.index,
            "fixtures",
            fixture.key,
            ENTITY_KEY,
          ]),
          message: unknownEntity(fixture.entity, entities),
          ...userText(
            `Unknown entity "${fixture.entity}"`,
            "Declare the entity, or point to another",
          ),
        },
      ];
    }
    return rowIssues(fixture, fieldsOf(entity), known);
  });
  return [...refIssues, ...fixtureIssues];
}
