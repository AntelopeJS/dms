import {
  digestOfJson,
  isJsonObject,
  type JsonObject,
  type MockupVersion,
  type PictureDigest,
  toJsonObject,
} from "../../mockup";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { modulesVersion } from "../../store";
import type { RegisteredPage } from "../../types";
import type { CaptureTarget } from "./capture";
import { localFrontendDigest } from "./frontend-code";

/** The fields of a spec page that draw the page alone; the others place it in the menu every page shows, and its fixtures feed its sub-pages and the pages naming the same entity. */
const OWN_FIELDS = new Set([
  "custom",
  "html",
  "css",
  "height",
  "states",
  "tree",
]);

/** What the running project serves the pages of a drawing: each page the spec extends, as the project registers it, by full id; what else of the project the viewer draws, the dashboard's settings and the pages and custom components of its modules; the digest of the frontend code of its modules loaded from a local folder, whose version stays as that code changes; and the {@link modulesVersion} it was read at, which no key holds. */
export interface ServedProject {
  live: ReadonlyMap<string, RegisteredPage>;
  shown: JsonObject;
  frontend: string;
  modules: number;
}

/** Whether the project still serves what `served` read: no module registered or dropped anything since, and its local frontend code is the same. */
export async function servesAsRead(
  served: Pick<ServedProject, "modules" | "frontend">,
): Promise<boolean> {
  return (
    served.modules === modulesVersion() &&
    served.frontend === (await localFrontendDigest())
  );
}

/** What every page of a drawing shows besides its version: the tenant it is drawn as, the version of the DMS that draws it, the modules the project runs, each as `id@version`, what the project serves them, the language and regional preferences of the owner it is drawn as, which its labels and dates follow, and the time zone of the browser that draws it, which an owner with no time zone sees. */
export interface DrawnWith {
  tenant: string | undefined;
  dms: string;
  installed: readonly string[];
  served: ServedProject;
  owner: Pick<
    User,
    "language" | "timeZone" | "weekStart" | "timeFormat" | "dateFormat"
  >;
  zone: string;
}

/**
 * The input key of each page and state `targets` draws of `version`: what
 * its picture is drawn from, the page itself, and what every page shows,
 * its menu, the rest of the spec but the flows, the compositions and the
 * design version it used, the version of the DMS, and what it is drawn with
 * (`with`). The spec pages that extend one page are drawn as one, so each
 * counts for that one; the page they extend, when the project registers it,
 * counts its blocks for them, and the rest of it, such as the title the menu
 * shows, for every page. A later version whose page has the same key shows
 * the same picture.
 */
export function pageKeys(
  version: Pick<MockupVersion, "spec" | "uses" | "design">,
  targets: readonly CaptureTarget[],
  { tenant, dms, installed, served, owner, zone }: DrawnWith,
): Map<string, PictureDigest> {
  const { pages, flows: _flows, $schema: _schema, ...rest } = version.spec;
  const specPages = Array.isArray(pages) ? pages.filter(isJsonObject) : [];
  const menu = specPages.map((page) =>
    Object.fromEntries(
      Object.entries(page).filter(([key]) => !OWN_FIELDS.has(key)),
    ),
  );
  const shared = digestOfJson({
    spec: rest,
    menu,
    drawn: toJsonObject({ uses: version.uses, design: version.design }),
    dms,
    tenant: tenant ?? null,
    installed: [...installed].sort(),
    owner: toJsonObject(owner),
    zone,
    served: toJsonObject({
      shown: served.shown,
      frontend: served.frontend,
      live: [...served.live]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, { components: _components, ...page }]) => [id, page]),
    }),
  });
  const byId = new Map(specPages.map((page) => [page.id, page]));
  return new Map(
    targets.map((target) => {
      const page = byId.get(target.state?.page ?? target.id);
      const base = page?.extends;
      const extended = [...served.live].find(([id]) => id === base)?.[1];
      return [
        target.id,
        digestOfJson({
          shared,
          pages:
            base === undefined
              ? [page ?? null]
              : specPages.filter((other) => other.extends === base),
          state: target.state?.name ?? null,
          extended: extended
            ? toJsonObject({ components: extended.components })
            : null,
        }),
      ];
    }),
  );
}
