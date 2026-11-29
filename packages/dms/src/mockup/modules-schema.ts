import type { JsonObject } from "./model";
import { MAX_PAGES, SLUG_PATTERN } from "./model";
import { knownModuleIds } from "./modules";

/** The JSON Schema of a spec's `modules`: catalog ids, and custom modules as objects. */
export function modulesSchema(): JsonObject {
  return {
    type: "array",
    maxItems: MAX_PAGES,
    uniqueItems: true,
    description:
      "The DMS modules the app needs. A string is a catalog module's id in the module store catalog: building the mockup installs it (`ajs project modules add <package>`), the viewer lists it, and it brings the pages of its manifest, drawn from fixtures. A spec page with the id of a manifest page, such as saas-plans, overrides it. An object is a custom module: a menu root grouping spec pages. Each module is a menu root, with its sub-sections, under the app's own menu.",
    items: {
      anyOf: [
        {
          enum: knownModuleIds(),
          description: "A catalog module's id.",
        },
        {
          type: "object",
          required: ["id", "title", "pages"],
          additionalProperties: false,
          description:
            "A custom module: a menu root listing spec pages. Its id is no catalog id.",
          properties: {
            id: { type: "string", pattern: SLUG_PATTERN.source },
            title: { type: "string" },
            icon: {
              type: "string",
              description: "An icon name, e.g. i-ph-truck.",
            },
            pages: {
              type: "array",
              maxItems: MAX_PAGES,
              description:
                "The ids of the spec pages the module lists, in menu order. A listed page sets no category.",
              items: { type: "string", pattern: SLUG_PATTERN.source },
            },
          },
        },
      ],
    },
  };
}
