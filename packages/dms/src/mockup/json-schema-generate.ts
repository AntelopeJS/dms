import {
  DEFAULT_GENERATED_ROWS,
  GENERATE_KEY,
  GENERATE_KINDS,
  MAX_GENERATED_ROWS,
} from "./generate";
import type { JsonObject } from "./model";

function rangeKind(
  key: string,
  bound: "number" | "integer",
  description: string,
): JsonObject {
  return {
    type: "object",
    required: [key],
    additionalProperties: false,
    description,
    properties: {
      [key]: {
        type: "array",
        prefixItems: [{ type: bound }, { type: bound }],
        minItems: 2,
        maxItems: 2,
        description: "[min, max], the minimum not above the maximum.",
      },
    },
  };
}

/** The JSON Schema of a `$generate` fixture, the rows the server makes up. */
export function generateDefinition(): JsonObject {
  return {
    type: "object",
    required: [GENERATE_KEY],
    additionalProperties: false,
    description:
      "Rows the server makes up, the same on every read of the spec: they are seeded by the mockup, the page and the fixture key. Read as an array of row objects, by a table's `fixture:<key>` as by any other block.",
    properties: {
      [GENERATE_KEY]: {
        type: "object",
        required: ["fields"],
        additionalProperties: false,
        properties: {
          rows: {
            type: "integer",
            minimum: 1,
            maximum: MAX_GENERATED_ROWS,
            default: DEFAULT_GENERATED_ROWS,
            description: "How many rows.",
          },
          fields: {
            type: "object",
            minProperties: 1,
            propertyNames: { minLength: 1 },
            description: "The value of each row field, by its kind.",
            additionalProperties: {
              anyOf: [
                {
                  enum: [...GENERATE_KINDS],
                  description:
                    '"id" is a unique text id (r1, r2...); "name", "email" (of the same row\'s person), "company", "city", "text" (a short sentence) and "date" (an ISO 8601 date and time within the last 30 days) are realistic text; "boolean" is true or false.',
                },
                rangeKind(
                  "number",
                  "number",
                  "A number in the range: an integer when both bounds are.",
                ),
                rangeKind(
                  "money",
                  "integer",
                  "An amount in the range, in whole minor units (cents).",
                ),
                {
                  type: "array",
                  items: { type: "string" },
                  minItems: 1,
                  description: "One of these values for each row.",
                },
              ],
            },
          },
        },
      },
    },
  };
}
