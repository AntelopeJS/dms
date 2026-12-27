import type { User } from "../auth/db";
import type { Tone } from "../tones";
import type { MaybePromise } from "../types";

/** Path every module page sits under, along with the modules catalog. */
export const MODULE_URL_PREFIX = "/modules";

/**
 * State a module reports on the modules catalog, rendered as a pill on its
 * tile: `live` (working normally, the default), `beta` (usable, still
 * changing), `update` (a newer version is available) or `attention`
 * (something needs a platform owner, such as a failing job).
 */
export type ModuleStatus = "live" | "beta" | "update" | "attention";

/**
 * Tone of one readout line: `success` (healthy figure), `info` (neutral
 * fact), `warning` (worth a look) or `error` (something is failing).
 */
export type ModuleReadoutTone = Extract<
  Tone,
  "success" | "info" | "warning" | "error"
>;

/**
 * One short line of a module's live readout on the catalog
 * (`42 tables · 1.9 GB`). `text` may be an i18n key prefixed with `$`.
 */
export interface ModuleReadoutLine {
  /** A line whose text is empty is dropped. */
  text: string;
  /** `info` when absent, or outside the four tones. */
  tone?: ModuleReadoutTone;
}

/**
 * Request the catalog hooks of a module run for. The catalog is owner-only,
 * so `user` is a platform owner; `tenantId` is the tenant the request is
 * scoped to.
 */
export interface ModuleCatalogContext {
  user: User | undefined;
  tenantId: string;
}

/** A module as `RegisterModule` declares it, shown on the modules catalog. */
export interface ModuleInfo {
  /**
   * Unique among the registered modules, else `RegisterModule` throws. Pages
   * name it in `MenuOptions.module`. It is also the URL segment under
   * `/modules`. Not `store`: `/modules/store` is the page of the module store.
   */
  id: string;
  /** Name on the catalog and in the menu. Accepts a `$` i18n key. */
  title: string;
  /** Text of the catalog tile. Accepts a `$` i18n key. */
  description: string;
  icon: string;
  /**
   * `id` of the page `/modules/<id>` opens. Without it, that is the first page
   * of the module's menu; an id no page of the module has logs a warning and
   * falls back to that page.
   */
  landingPage?: string;
  /** Version shown on the catalog tile (`1.4.0`). */
  version?: string;
  /**
   * Catalog category the module is filed under (`Content`, `Developer`…).
   * May be an i18n key prefixed with `$`. Without one, a module the store
   * lists takes its category there, and any other is grouped under a generic
   * "Other" category. Unrelated to menu categories.
   */
  catalogCategory?: string;
  /**
   * Reports the module's current state on the catalog. Called on each catalog
   * load; a hook that throws, does not answer within two seconds or returns
   * another value is ignored and the module shows as `live`.
   */
  status?: (context: ModuleCatalogContext) => MaybePromise<ModuleStatus>;
  /**
   * Returns a few short lines (two read best) saying what the module is doing
   * right now; the tile shows the first three. Called on each catalog load; a
   * hook that throws or does not answer within two seconds is ignored and the
   * tile shows no readout.
   */
  readout?: (
    context: ModuleCatalogContext,
  ) => MaybePromise<ModuleReadoutLine[]>;
  /**
   * Optional category that groups the module's "loose" pages (pages declared
   * with `module` but no explicit `category`) under a real, controllable
   * heading instead of the default "Pages" label. When omitted, loose pages
   * fall back to the generic "Pages" grouping.
   *
   * The category has the id `pages`, so a loose page's full id is
   * `modules.<module id>.pages.<page id>`. Its `urlSlug` defaults to `pages`,
   * and an empty or missing `displayName` to `$menu.section.pages`.
   */
  defaultCategory?: {
    displayName?: string;
    icon?: string;
    order?: number;
    urlSlug?: string;
  };
}
