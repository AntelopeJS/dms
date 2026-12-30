import { afterEach, beforeEach, vi } from "vitest";
import type { App } from "vue";
import { usePreferences } from "../../layers/dms-core/app/composables/user/usePreferences";
import type { TableCountQuery } from "../../layers/dms-ui/app/entries/composables/table-view/useTableRows";
import {
  PAGING_DISPLAY_NAME,
  PagingDisplay,
  type MountConfig,
} from "../table-view-paging-display";
import { engine } from "./api-data-runtime";
import { mountTableView, tableViewRuntime } from "./table-view-runtime";

const apps: Array<{ unmount: () => void }> = [];
export const requests: string[] = [];
export const queries: Array<TableCountQuery["query"]> = [];
export const listing = { total: 0 };

/** Mounts a `TableView` against the harness runtime and tracks its app for cleanup. */
export async function mount(
  config: MountConfig = {},
  prepare?: (app: App) => void,
): Promise<HTMLElement> {
  const result = await mountTableView(config, prepare);
  apps.push(result.app);
  return result.container;
}

/** Clicks the first element matching `selector` inside `host`. */
export function click(host: HTMLElement, selector: string): void {
  const button = host.querySelector(selector);
  if (!(button instanceof HTMLElement)) throw new Error(`Missing ${selector}`);
  button.click();
}

/** Clicks the button whose trimmed text matches `label` inside `host`. */
export function clickText(host: HTMLElement, label: string): void {
  const button = [...host.querySelectorAll("button")].find(
    (element) => element.textContent?.trim() === label,
  );
  if (!button) throw new Error(`Missing ${label}`);
  button.click();
}

/** Unmounts the most recently mounted `TableView`. */
export function unmount(): void {
  apps.pop()?.unmount();
}

/** Updates both the stubbed route and `window.location` for `/orders`. */
export function arrive(query: Record<string, string>): void {
  Object.assign(engine.useDmsRoute(), { path: "/orders", query });
  window.history.replaceState(
    null,
    "",
    `/orders?${new URLSearchParams(query)}`,
  );
}

/** Installs the shared `beforeEach`/`afterEach` hooks for mounted `TableView` tests. */
export function useTableViewHarness(): void {
  beforeEach(async () => {
    document.cookie = "dms-preferences=; path=/; max-age=0";
    localStorage.clear();
    window.history.replaceState(null, "", "/");
    requests.length = 0;
    queries.length = 0;
    listing.total = 0;
    await tableViewRuntime(
      async (url: string, options?: { query?: TableCountQuery["query"] }) => {
        requests.push(url);
        if (url.endsWith("/list")) queries.push(options?.query ?? {});
        return { results: [], total: listing.total, offset: 0, limit: 10 };
      },
    );
    vi.stubGlobal("resolveDmsComponent", (name: string) =>
      name === PAGING_DISPLAY_NAME ? PagingDisplay : undefined,
    );
    usePreferences().removePreference("tables");
  });

  afterEach(() => {
    apps.splice(0).forEach((app) => app.unmount());
    vi.unstubAllGlobals();
  });
}
