/** A settings page a module adds under `/settings`: its full page id, its title and its icon. */
export interface ModuleSettingsPage {
  id: string;
  title: string;
  icon: string;
}

/**
 * A widget a module puts in the sidebar. Its `id` is `<module>:<widget>`, the
 * id of the real widget it stands for, so the viewer hides that one.
 */
export type ModuleWidget =
  | { id: string; kind: "workspace-switcher"; position: "above-search" }
  | {
      id: string;
      kind: "sketch";
      title?: string;
      html: string;
      css?: string;
      height?: number;
      position: "above-search" | "below-search";
    };

/** What a catalog module shows in a mockup that installs it: its store card, its widgets and its settings pages. */
export interface ModuleManifest {
  title: string;
  description: string;
  /** Installing the module makes the app multi-tenant: the viewer shows it in SaaS mode. */
  tenancy?: true;
  widgets: ModuleWidget[];
  /** What the module adds under `/settings`. */
  settings: ModuleSettingsPage[];
}

/**
 * What each bundled catalog module shows in a mockup that installs it, keyed
 * by catalog id. A module draws no page of its own: a mockup shows the pages
 * it adds or extends, never a catalog module's unchanged ones.
 */
export const MODULE_MANIFESTS = {
  ai: {
    title: "AI",
    description: "An assistant that reads and edits the dashboard.",
    widgets: [],
    settings: [],
  },
  api: {
    title: "API",
    description: "Keys and documentation to call the app from outside.",
    widgets: [],
    settings: [
      { id: "settings.api.keys", title: "API keys", icon: "i-ph-key" },
    ],
  },
  automation: {
    title: "Automation",
    description: "Workflows that run on events and schedules.",
    widgets: [],
    settings: [],
  },
  database: {
    title: "Database",
    description: "Connects an external database and explores its schema.",
    widgets: [],
    settings: [],
  },
  lang: {
    title: "Languages",
    description: "Translated fields and a language picker.",
    widgets: [],
    settings: [],
  },
  mailing: {
    title: "Mailing",
    description: "Transactional and campaign emails.",
    widgets: [],
    settings: [
      {
        id: "settings.mailing.senders",
        title: "Senders",
        icon: "i-ph-paper-plane-tilt",
      },
    ],
  },
  marketing: {
    title: "Marketing",
    description: "Campaigns, audiences and their analytics.",
    widgets: [],
    settings: [],
  },
  media: {
    title: "Media",
    description: "A library of images and files.",
    widgets: [],
    settings: [],
  },
  saas: {
    title: "SaaS",
    description: "Workspaces, plans and subscription billing.",
    tenancy: true,
    widgets: [
      {
        id: "saas:workspace-switcher",
        kind: "workspace-switcher",
        position: "above-search",
      },
    ],
    settings: [
      {
        id: "settings.workspace.general",
        title: "General",
        icon: "i-ph-sliders-horizontal",
      },
      {
        id: "settings.workspace.billing",
        title: "Billing",
        icon: "i-ph-currency-eur",
      },
      {
        id: "settings.workspace.data-export",
        title: "Data export",
        icon: "i-ph-download-simple",
      },
    ],
  },
} satisfies Readonly<Record<string, ModuleManifest>>;

/** The manifest of catalog module `id`; none for an id that is no catalog module. */
export function manifestOf(id: string): ModuleManifest | undefined {
  return Object.entries(MODULE_MANIFESTS).find(([key]) => key === id)?.[1];
}
