import type { RequestContext } from "@antelopejs/interface-api";

export function queryOf({ url }: RequestContext, name: string): string {
  return url.searchParams.get(name) ?? "";
}
