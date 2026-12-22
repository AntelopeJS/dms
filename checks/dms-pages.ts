import { readFileSync } from "node:fs";
import type { APIRequestContext } from "playwright-core";
import { z } from "zod";

/** A page a running DMS registered, under the module that declares it. */
export interface DeclaredPage {
  /** The path the page is served at, its parameters as `:name`. */
  slug: string;
  module: string;
  /** Left out of the menu: the DMS only links to it. */
  hidden: boolean;
}

const SiteLayoutSchema = z.object({
  isOwner: z.boolean(),
  modules: z.record(z.string(), z.object({})),
  siteLayout: z.object({
    pages: z.record(
      z.string(),
      z.object({
        fullId: z.string(),
        module: z.string().optional(),
        hidden: z.boolean().optional(),
      }),
    ),
  }),
});

const StorageStateSchema = z.object({
  cookies: z.array(
    z.object({
      name: z.string(),
      value: z.string(),
      domain: z.string(),
      path: z.string(),
      expires: z.number(),
      httpOnly: z.boolean(),
      secure: z.boolean(),
      sameSite: z.enum(["Strict", "Lax", "None"]),
    }),
  ),
});

/**
 * The cookies of a signed-in session, from a Playwright storage state file.
 * `npx playwright open --save-storage=<file> <url>` writes one after a sign-in.
 * The dashboard renews a session as it is used and refuses the old one, so a
 * bench writes the file back when it ends, and nothing else uses the session
 * meanwhile.
 */
export function sessionCookies(file: string) {
  return StorageStateSchema.parse(JSON.parse(readFileSync(file, "utf8")))
    .cookies;
}

/**
 * Every page the DMS registered, from its own site layout, menu pages first.
 * A page that names no module belongs to the module its `/modules/<id>/`
 * address names, else to its top-level category (`settings`, `pages`).
 */
export async function declaredPages(
  request: APIRequestContext,
  url: string,
): Promise<DeclaredPage[]> {
  const answer = await request.get(new URL("/dms/sitelayout", url).href);
  const { isOwner, modules, siteLayout } = SiteLayoutSchema.parse(
    await answer.json(),
  );
  if (!isOwner)
    throw new Error("the session is signed out, or is not the owner's");
  return Object.entries(siteLayout.pages)
    .map(([slug, page]) => {
      const [, root, id] = slug.split("/");
      const addressed = root === "modules" && Object.hasOwn(modules, id ?? "");
      return {
        slug,
        module:
          page.module ?? (addressed ? id : page.fullId.split(".")[0]) ?? slug,
        hidden: page.hidden ?? false,
      };
    })
    .sort((left, right) => Number(left.hidden) - Number(right.hidden));
}
