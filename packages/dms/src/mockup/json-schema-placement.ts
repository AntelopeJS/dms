import type { JsonObject } from "./model";
import { DOTTED_ID_PATTERN, SLUG_PATTERN } from "./model";
import { SETTINGS_SECTIONS } from "./settings-sections";

/** The properties of a page that place it in a module, under the settings or on an existing page. */
export const PAGE_PLACEMENT_PROPERTIES: JsonObject = {
  settings: {
    enum: [true, ...SETTINGS_SECTIONS],
    description:
      'Adds the page to the dashboard\'s Settings. true files it directly under the settings root, settingsCategory: its full id is settings.<id> and its path /settings/<id>. "account" files it in the Account section, accountSettingsCategory: settings.user.<id>, /settings/user/<id>. "workspace" files it in the Workspace section, workspaceSettingsCategory: settings.workspace.<id>, /settings/workspace/<id>. Without a layout of its own, it is drawn in the settings layout. Not with `category`, `module` or `extends`.',
  },
  module: {
    type: "string",
    pattern: SLUG_PATTERN.source,
    description:
      "The id of a module the spec's modules list, a catalog id or a custom one: the page is added to that module's owner-only root, /modules/<id>, as a page declared with `module` under RegisterModule. Not with `extends`.",
  },
  extends: {
    type: "string",
    pattern: DOTTED_ID_PATTERN.source,
    description:
      "The full dotted id of an existing page of the app or of an installed module, such as settings.workspace.members, saas.billing or orders.list. The page's blocks are the components a @RegisterPageExtension(<extends>) class injects into that page, and the mockup draws them among the page's real blocks, read from the project's registries. Several pages may extend one target. Not with `module`, and not a page of this spec.",
  },
  before: {
    type: "string",
    pattern: DOTTED_ID_PATTERN.source,
    description:
      "Needs `extends`. The anchor on the target page the blocks go before, a static field name or a dotted path such as table or content.tasks, as .before(anchor). Not with `after`.",
  },
  after: {
    type: "string",
    pattern: DOTTED_ID_PATTERN.source,
    description:
      "Needs `extends`. The anchor on the target page the blocks go after, as .after(anchor). Not with `before`. With neither, the blocks are appended after the target's own.",
  },
  order: {
    type: "number",
    description:
      "Needs `extends`. Orders extensions that land at the same spot, as .order(n): the lower goes first, a missing one is 0, and equal orders fall back to the page id, then the spec's order.",
  },
  sourceVersion: {
    type: "string",
    minLength: 1,
    description:
      "Needs `extends`. The version of the extended page's built source the extension was last in sync with: recorded when the extension is written, and moved by Sync from build. The viewer warns once the built page moves past it. Leave it out when you write an extension.",
  },
};
