import { ENTITY_KEY } from "./entities";
import { GENERATE_KEY } from "./generate";
import { KEY_PATTERN, PLAIN_FIELD_TYPES } from "./model";
import type { JsonObject } from "./model";

const ENTITY_NAME: JsonObject = {
  type: "string",
  pattern: KEY_PATTERN.source,
};

const PLAIN_FIELD_NOTE =
  'string; number; price (a whole number of minor units, cents: 1250 is 12.50); boolean; date (a string "Date.parse" reads, such as 2026-11-13); email; url (an absolute URL).';

/** The JSON Schema of a spec's `entities`. */
export const ENTITIES_SCHEMA: JsonObject = {
  type: "object",
  propertyNames: { pattern: KEY_PATTERN.source },
  description:
    'The app\'s data model: its tables, by name. The viewer draws them as a diagram of their relations and a browser of their rows. An entity holds rows of its own in "rows", and a page fixture { "entity": "<name>", "rows": [...] } adds the rows of one; both are checked against its fields. An entity with neither lists no rows in the browser. Declare an entity before a fixture points at it.',
  additionalProperties: {
    type: "object",
    required: ["fields"],
    additionalProperties: false,
    properties: {
      tenantScoped: {
        type: "boolean",
        description:
          'true when each tenant has its own rows of this entity, as with a tenant-scoped DMS model. The entity then has a "tenantId" string field right after "id", declared or implied, and SaaS mode shows a tenant only the rows whose "tenantId" is its id.',
      },
      rows: {
        type: "array",
        items: { type: "object" },
        description:
          "The entity's own rows, as objects keyed by field name. They are checked like a fixture's rows, listed by the DB explorer before the rows of the fixtures that point at the entity, and read by no block: a block reads only its page fixtures.",
      },
      fields: {
        type: "object",
        propertyNames: { pattern: KEY_PATTERN.source },
        description:
          'The columns of the entity, by name. "id" is the key of every row: leave it out and it is a string field; declare it to give it another type. The viewer draws "id" first, then the other fields in this order.',
        additionalProperties: {
          oneOf: [
            {
              type: "object",
              required: ["type"],
              additionalProperties: false,
              description: `A plain field. Types: ${PLAIN_FIELD_NOTE}`,
              properties: { type: { enum: [...PLAIN_FIELD_TYPES] } },
            },
            {
              type: "object",
              required: ["type", "values"],
              additionalProperties: false,
              description: "A field that takes one of a fixed list of values.",
              properties: {
                type: { const: "enum" },
                values: {
                  type: "array",
                  minItems: 1,
                  items: { type: "string", minLength: 1 },
                  description: "The values it takes, at least one.",
                },
              },
            },
            {
              type: "object",
              required: ["type", "to"],
              additionalProperties: false,
              description:
                "A field that holds the id of a row of another entity, drawn as a relation in the diagram.",
              properties: {
                type: { const: "ref" },
                to: {
                  ...ENTITY_NAME,
                  description:
                    "The entity it points to. It must be one of the spec's entities.",
                },
              },
            },
          ],
        },
      },
    },
  },
};

/** The JSON Schema of a fixture that holds the rows of an entity. */
export function entityFixtureDefinition(): JsonObject {
  return {
    type: "object",
    required: [ENTITY_KEY, "rows"],
    additionalProperties: false,
    description:
      "The rows of an entity, as a fixture. Read as an array of row objects, by a table's `fixture:<key>` as by any other block. Every row is checked against the entity: each key is one of its fields, each value fits the field's type (null always does), and a ref holds the id of a row of its target once the target has rows. The viewer lists them in the data browser.",
    properties: {
      [ENTITY_KEY]: {
        ...ENTITY_NAME,
        description: "The name of one of the spec's entities.",
      },
      rows: {
        type: "array",
        items: { type: "object" },
        description:
          "The rows, as objects keyed by field name. A row whose id an earlier row of the entity has is dropped.",
      },
    },
  };
}

/** The JSON Schema of a page's `fixtures`: any value, a generated one or the rows of an entity. */
export const FIXTURES_SCHEMA: JsonObject = {
  type: "object",
  propertyNames: { pattern: KEY_PATTERN.source },
  additionalProperties: {
    anyOf: [
      { $ref: "#/$defs/generate" },
      { $ref: "#/$defs/entityFixture" },
      {
        not: {
          type: "object",
          anyOf: [
            { required: [GENERATE_KEY] },
            { required: [ENTITY_KEY, "rows"] },
          ],
        },
      },
    ],
  },
  description:
    'Data a block reads: an option "fixture:<key>" is served from here. A value { "$generate": { "rows", "fields" } } is replaced by generated rows; a value { "entity", "rows" } holds the rows of an entity of the spec.',
};

/** The JSON Schema of a spec's top-level `fixtures`: the tenants of SaaS mode. */
export const SPEC_FIXTURES_SCHEMA: JsonObject = {
  type: "object",
  required: ["tenants"],
  additionalProperties: false,
  description: "Data the mockup itself draws, beside the data of its pages.",
  properties: {
    tenants: {
      type: "array",
      description:
        'The workspaces the viewer\'s SaaS mode lists in its switcher. A mockup that lists the "saas" module can be viewed as one of them: rows of a tenant-scoped entity whose "tenantId" is another tenant\'s are hidden.',
      items: {
        type: "object",
        required: ["id", "name"],
        additionalProperties: false,
        properties: {
          id: {
            type: "string",
            minLength: 1,
            description:
              'The tenant\'s id, which "tenantId" holds in its rows. Unique.',
          },
          name: { type: "string", description: "The name the switcher shows." },
          plan: {
            type: "string",
            description: "The plan, shown under the name in the switcher.",
          },
        },
      },
    },
  },
};
