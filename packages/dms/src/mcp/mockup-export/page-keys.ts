import {
  DMS_VERSION,
  digestOfJson,
  isJsonObject,
  type MockupVersion,
  type PictureDigest,
  toJsonObject,
} from "../../mockup";
import type { CaptureRequest } from "./capture";

/** The fields of a spec page that draw the page alone; the others place it in the menu every page shows, and its fixtures feed its sub-pages and the pages naming the same entity. */
const OWN_FIELDS = new Set([
  "custom",
  "html",
  "css",
  "height",
  "states",
  "tree",
]);

/**
 * The input key of each page and state `targets` draws of `version`: what
 * its picture is drawn from, the page itself, and what every page shows,
 * its menu, the rest of the spec but the flows, the compositions and the
 * design version it used, and the version of the DMS. A later version whose
 * page has the same key shows the same picture.
 */
export function pageKeys(
  version: Pick<MockupVersion, "spec" | "uses" | "design">,
  targets: CaptureRequest["pages"],
  tenant: string | undefined,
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
    dms: DMS_VERSION,
    tenant: tenant ?? null,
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
