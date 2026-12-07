import { z } from "zod";
import type { PageLayout } from "../types";

type LayoutComponents = PageLayout["components"];

const SEARCH_URL = /"searchUrl":("(?:[^"\\]|\\.)*")/g;

const urlsByComponents = new WeakMap<LayoutComponents, ReadonlySet<string>>();

/**
 * The `searchUrl` of every picker a page's serialized components carry: the
 * routes its relation fields and filters read options from. Computed once per
 * assembled layout.
 *
 * @internal
 */
export function pickerSearchUrls(
  components: LayoutComponents,
): ReadonlySet<string> {
  const cached = urlsByComponents.get(components);
  if (cached) return cached;
  const urls = new Set<string>();
  for (const match of JSON.stringify(components).matchAll(SEARCH_URL)) {
    urls.add(z.string().parse(JSON.parse(match[1])));
  }
  urlsByComponents.set(components, urls);
  return urls;
}
