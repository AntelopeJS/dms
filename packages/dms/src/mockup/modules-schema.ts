import type { JsonObject } from "./model";
import { SLUG_PATTERN } from "./model";
import { knownModuleIds } from "./modules";

/** The JSON Schema of a spec's `modules`: catalog ids, and custom modules as objects. */
export function modulesSchema(): JsonObject {
  return {
    type: "array",
    uniqueItems: true,
    description:
      "The DMS modules the app installs. A string is a catalog module's id in the module store catalog: building the mockup installs it (`ajs project modules add <package>`), the viewer's Modules button lists it in the module store, and it brings its sidebar widgets and settings pages, drawn from the spec's fixtures. An installed module's own pages are never drawn: the mockup shows only the pages it adds or extends. An object is a custom module, which a page joins with its `module`. A module that provides tenancy, such as saas, makes the viewer show the mockup in SaaS mode, as the first of fixtures.tenants.",
    items: {
      anyOf: [
        {
          enum: knownModuleIds(),
          description: "A catalog module's id.",
        },
        {
          type: "object",
          required: ["id", "title"],
          additionalProperties: false,
          description:
            "A custom module, listed in the module store. Spec pages with its id as `module` sit at its owner-only root, /modules/<id>. Its id is no catalog id.",
          properties: {
            id: { type: "string", pattern: SLUG_PATTERN.source },
            title: { type: "string" },
            icon: {
              type: "string",
              description: "An icon name, e.g. i-ph-truck.",
            },
            description: {
              type: "string",
              description: "A line the module store shows on its card.",
            },
          },
        },
      ],
    },
  };
}
