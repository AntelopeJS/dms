import type { JsonObject } from "./model";
import { SLUG_PATTERN } from "./model";

/**
 * The JSON Schema of a spec's `modules`: the ids of the module store's
 * catalog, and custom modules as objects.
 */
export function modulesSchema(catalogIds: readonly string[]): JsonObject {
  return {
    type: "array",
    uniqueItems: true,
    description:
      "The DMS modules the app installs. A string is a catalog module's id in the module store catalog (the remote `store.catalogUrl` one when it answers, the bundled one otherwise; `mockup_module_catalog` lists it). A module the project does not run is a spec warning naming its `ajs project modules add <package>` command: the `mockup_install_modules` tool installs the spec's missing modules once the user approves. An installed module is never described in the spec: the viewer reads its root, pages, page extensions, settings pages and tenancy from the DMS runtime registries the real menu is built from, and lists it in the module store opened by the viewer's Modules button. The mockup draws only the pages it adds or extends. An object is a custom module, which a page joins with its `module`. A module that owns a tenant access gate, such as saas, makes the viewer show the mockup in SaaS mode, as the first of fixtures.tenants.",
    items: {
      anyOf: [
        {
          enum: [...catalogIds],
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
