import {
  digestOfJson,
  isJsonObject,
  type MockupVersion,
  type PictureDigest,
  toJsonObject,
} from "../../mockup";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type { CaptureTarget } from "./capture";

/** The fields of a spec page that draw the page alone; the others place it in the menu every page shows, and its fixtures feed its sub-pages and the pages naming the same entity. */
const OWN_FIELDS = new Set([
  "custom",
  "html",
  "css",
  "height",
  "states",
  "tree",
]);

/** What every page of a drawing shows besides its version: the tenant it is drawn as, the version of the DMS that draws it, the modules the project runs, each as `id@version`, the language and regional preferences of the owner it is drawn as, which its labels and dates follow, the time zone of the browser that draws it, which an owner with no time zone sees, and the day it is drawn on, which its calendars and relative dates count from. */
export interface DrawnWith {
  tenant: string | undefined;
  dms: string;
  installed: readonly string[];
  owner: Pick<
    User,
    "language" | "timeZone" | "weekStart" | "timeFormat" | "dateFormat"
  >;
  zone: string;
  day: string;
}

/**
 * The input key of each page and state `targets` draws of `version`: what
 * its picture is drawn from, the page itself, and what every page shows,
 * its menu, the rest of the spec but the flows, the compositions and the
 * design version it used, the version of the DMS, and what it is drawn with
 * (`with`). A later version whose page has the same key shows the same
 * picture.
 */
export function pageKeys(
  version: Pick<MockupVersion, "spec" | "uses" | "design">,
  targets: readonly CaptureTarget[],
  { tenant, dms, installed, owner, zone, day }: DrawnWith,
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
    day,
  });
  const byId = new Map(specPages.map((page) => [page.id, page]));
  return new Map(
    targets.map((target) => [
      target.id,
      digestOfJson({
        shared,
        page: byId.get(target.state?.page ?? target.id) ?? null,
        state: target.state?.name ?? null,
      }),
    ]),
  );
}
