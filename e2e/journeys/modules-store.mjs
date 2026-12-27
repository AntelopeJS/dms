import { readFileSync } from "node:fs";
import { booleanIn, isInstallable, isRecord, isStoreModule, listIn, stringIn } from "../rows.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const LOCALE = new URL("../../packages/dms/frontend-vue/layers/dms-layout/i18n/locales/layout-en-GB.json", import.meta.url);

/**
 * The English tile title of each catalog module, which names its article.
 *
 * @returns {Map<string, string>}
 */
function catalogTitles() {
  /** @type {unknown} */
  const locale = JSON.parse(readFileSync(LOCALE, "utf8"));
  const store = isRecord(locale) && isRecord(locale.modules) ? locale.modules.store : undefined;
  const catalog = isRecord(store) ? store.catalog : undefined;
  /** @type {Map<string, string>} */
  const titles = new Map();
  for (const [id, entry] of Object.entries(isRecord(catalog) ? catalog : {})) {
    const title = stringIn(entry, "title");
    if (title !== undefined) titles.set(id, title);
  }
  return titles;
}

const MODULES = "/modules";
const STORE = "/modules/store";
const LISTING = "/dms/store/listing";

async function signedIn(/** @type {Ctx} */ ctx) {
  const tab = await ctx.tab("admin");
  await tab.signIn("admin");
  return tab;
}

/** The installed modules page and the module store, read-only outside development. */
export const journeys = [
  {
    id: "installed-modules-open",
    title: "Modules lists the playground's two modules with their status, and Open starts a module from its home page",
    entryPoint: "/modules",
    async run(/** @type {Ctx} */ ctx) {
      const tab = await signedIn(ctx);
      await tab.goto(MODULES);
      await ctx.verify("both installed modules are listed with their status", [
        tab.visible({ role: "heading", name: "Installed 2" }),
        tab.visible({ role: "article", name: "Demo Module" }),
        tab.visible({ role: "article", name: "Plain Module" }),
        tab.shows(/1 sync job failing/),
      ]);
      await tab.click({ role: "link", name: "Open", within: { role: "article", name: "Demo Module" } });
      await ctx.verify("Open leaves the modules page for the module's home", [tab.at(/^\/(?!modules$)/)]);
      await tab.goto(MODULES);
      await tab.click({ role: "radio", name: "Developer 1" });
      await ctx.verify("the category filter keeps only the developer module", [
        tab.visible({ role: "article", name: "Plain Module" }),
        tab.visible({ role: "article", name: "Demo Module" }, { hidden: true }),
      ]);
    },
  },
  {
    id: "modules-search-empty",
    title: "a module search that matches nothing shows no module, and clearing it brings them back",
    entryPoint: "/modules search, /modules/store search",
    async run(/** @type {Ctx} */ ctx) {
      const tab = await signedIn(ctx);
      await tab.goto(STORE);
      await tab.fill({ role: "textbox", name: "Search the store" }, "qqxzjjwv");
      await ctx.verify("the store says nothing matches", [
        tab.shows(/No module in the store matches “qqxzjjwv”/),
        tab.count({ role: "article" }, 0),
      ]);
      await tab.click({ role: "button", name: "Clear search" });
      await ctx.verify("clearing the search lists the catalog again", [tab.visible({ role: "article", name: "API" })]);
      await tab.goto(MODULES);
      await tab.fill({ role: "textbox", name: "Search modules" }, "qqxzjjwv");
      await ctx.verify("the installed list hides every module", [tab.count({ role: "article" }, 0)]);
    },
  },
  {
    id: "store-read-only-outside-dev",
    title: "outside development the store lists the catalog with Install disabled, and the install API answers 403",
    entryPoint: "/modules/store, POST /dms/store/install",
    backend: "production",
    async run(/** @type {Ctx} */ ctx) {
      const tab = await signedIn(ctx);
      await tab.goto(STORE);
      await ctx.verify("the store explains it is read-only and disables Install", [
        tab.shows(/The store is read-only here/),
        tab.enabled({ role: "button", name: "Install", within: { role: "article", name: "API" } }, { disabled: true }),
      ]);
      const install = await ctx.api("install the API module", { method: "POST", path: "/dms/store/install", body: { id: "api" } });
      const listing = await ctx.api("read the store listing", { method: "GET", path: LISTING });
      const api = listIn(listing.body, "modules", isStoreModule).find((entry) => entry.id === "api");
      await ctx.verify("nothing is installed", [
        ctx.status(install, 403),
        ctx.equal("error", install.body, "error.store_disabled"),
        ctx.equal("store enabled", booleanIn(listing.body, "enabled"), false),
        ctx.equal("the API module stays available, not installed", api?.state, "available"),
      ]);
    },
  },
  {
    id: "store-open-in-dev",
    title: "on a development backend the store enables Install, and the install API passes the development gate",
    entryPoint: "/modules/store, POST /dms/store/install",
    backend: "dev",
    async run(/** @type {Ctx} */ ctx) {
      const tab = await signedIn(ctx);
      const before = await ctx.api("read the store listing", { method: "GET", path: LISTING });
      const entries = listIn(before.body, "modules", isStoreModule);
      const titles = catalogTitles();
      await tab.goto(STORE);
      const offers = entries.flatMap((entry) => {
        const title = titles.get(entry.id);
        return title === undefined || entry.state !== "available"
          ? []
          : [
              tab.enabled(
                { role: "button", name: "Install", within: { role: "article", name: title } },
                { disabled: !isInstallable(entry) },
              ),
            ];
      });
      await ctx.verify("the store is open and offers Install exactly on the modules it can install", [
        tab.shows(/The store is read-only here/, { not: true }),
        ctx.holds("the listing names available modules", offers.length > 0, offers.length),
        ...offers,
      ]);
      const install = await ctx.api("install a module the catalog does not hold", {
        method: "POST",
        path: "/dms/store/install",
        body: { id: "no-such-module" },
      });
      const listing = await ctx.api("read the store listing", { method: "GET", path: LISTING });
      await ctx.verify("the route reaches the catalog lookup and installs nothing", [
        ctx.status(install, 404),
        ctx.equal("error", install.body, "error.store_module_unknown"),
        ctx.equal("store enabled", booleanIn(listing.body, "enabled"), true),
        ctx.equal("nothing runs", booleanIn(listing.body, "busy"), false),
      ]);
    },
  },
];
