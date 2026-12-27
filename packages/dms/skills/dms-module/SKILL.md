---
name: dms-module
description: Packages a distributable DMS extension module, one other projects install like the official dms-* modules. Use when creating a publishable DMS module, editing its package.json antelopeJs manifest (implements, skills), registering it with RegisterModule, or defining the module's own AntelopeJS interface package. For an app that only uses the DMS, use dms-project.
icon: i-ph-package
category: packaging
tags: [module, packaging, distribution, interfaces, frontend, inertia]
---

# Building a distributable DMS module

> **Most work on the DMS is a project, not a module.** An app that loads the DMS and registers
> its own pages wants **dms-project** — not this. This skill is the rarer case: packaging a
> reusable extension to *ship* to other projects (the way the official `dms-*` modules do).
> The page/component/auth APIs are identical to a project; only the packaging differs.

For the mental model see the **dms** skill; for the framework underneath
(`ImplementInterface`, the `ajs` CLI) see the **antelopejs** skill. A DMS module is an
ordinary AntelopeJS module that (1) depends on **`@antelopejs/interface-dms`**, (2) registers a
module + pages on load, and (3) attaches a Vue 3 module via `AddFrontendModule` for any custom
frontend. A consumer installs it and adds it to their `antelope.config.ts` as a
`package`/`git` module — not as the project's `local` module. The official modules are the
reference implementations; full walkthrough: `https://dms.antelopejs.com/docs/shipping/distributable-module`.
See [REFERENCE.md](REFERENCE.md) for the directory layout, the full `package.json` manifest,
defining the module's own interface, and the scaffolding checklist.

## The `package.json` manifest

The `antelopeJs` block is what makes it a DMS module ([REFERENCE.md](REFERENCE.md) has the full
manifest, including the `exports` entries for an interface subpath).
`implements` lists only the interfaces the module *provides* — the official modules keep it `[]`
when they provide none (`dms-lang`); consumed interfaces are plain `dependencies`
(no manifest field). Typical dependencies:
`@antelopejs/interface-{core,dms,api,api-util,auth,database,database-decorators}`. `@antelopejs/dms`
is in `devDependencies`, for the playground and the checks: the project brings the DMS. The frontend is
attached by the `AddFrontendModule` call in `construct` and declared as `"dmsFrontend": "dist/frontend-module.js"`
in `package.json`: `ajs dms dev`, `build` and `start` read that declaration, not the backend, and leave
out a module without it.

**Ship a skill.** Add `skills/<module-name>/SKILL.md` (frontmatter `name`, a trigger-rich
`description`, `icon`, `category`, `tags`) saying when and how to use the module, list `"skills"` in
`files`, and declare `"antelopeJs": { "skills": ["./skills"] }`. The **antelopejs** plugin links it into
Claude Code and Codex projects and dms-assistant loads it — `https://dms.antelopejs.com/docs/ai-and-claude-code/skill-catalog`.

## The lifecycle entry (`src/index.ts`)

The AntelopeJS loader calls four optional exports. Register everything in `construct`; start
runtime work in `start`; tear down in `stop`/`destroy`. Side-effect imports (`import "./pages"`)
run the `@RegisterPage` decorators.

```ts
import "./db";
import "./pages";
import path from "node:path";
import { ImplementInterface } from "@antelopejs/interface-core";
import { AddFrontendModule, RegisterModule } from "@antelopejs/interface-dms/page";

export const myModule = RegisterModule({
  id: "<name>",                       // the module id pages attach to (module: "<name>")
  title: "$dms_<name>.title",         // i18n key — add it to every locale file
  description: "$dms_<name>.description",
  icon: "i-ph-cube",
  // landingPage: "<page-id>",   defaultCategory: { displayName: "…", icon: "…", order: 0 },
});

export async function construct(config: Config): Promise<void> {
  void ImplementInterface(            // wire the module's own interface to its implementation, if any
    await import("<your-interface-package>"),   // the companion @scope/interface-<name> package
    await import("./implementations/<name>"),
  );
  AddFrontendModule({
    name: "<your-module-package>",
    sourcePath: path.join(__dirname, "../frontend"),
    renderer: { name: "vue", version: "3" },
    options: {},
    privateOptions: {},
    // priority: 1,                   // higher than the base module (0) to take one of its component names
  });
}

export async function start(): Promise<void> { /* RegisterSchema("<name>") once the DB is up; cron, caches */ }
export function stop(): void { /* stop cron, release resources */ }
export function destroy(): void { /* deactivate subscriptions */ }
```

`RegisterModule` runs at import time (top level), so the module exists before its pages
register — it returns the module's root `CategoryInfo`. `AddFrontendModule` is what surfaces the
module's frontend; without it the module is backend-only. Keep its argument in a pure
`export function frontendModule(config, { dev })` in `src/frontend-module.ts` (no runtime imports:
`ajs dms build` loads that file on its own) and call `AddFrontendModule(frontendModule(config, …))`,
as the official modules do; `dmsFrontend` names its compiled file.

`renderer` names the framework (Vue 3), not a loader release. The `@antelopejs/dms-frontend`
releases the frontend module runs on go in the frontend module's own `package.json`, as
`"engines": { "@antelopejs/dms-frontend": ">=0.9.0 <0.10.0" }`: the loader refuses the module
outside that range. Cap it below the next loader minor while the loader is 0.x.

An absolute link (a public file, a snippet to copy, a mail) is built on `await GetApiBaseUrl()`
(`@antelopejs/interface-dms/api-base-url`, the backend) or `await GetClientBaseUrl()`
(`/client-base-url`, the dashboard), never on `Host` / `X-Forwarded-*`: a reverse proxy may not
forward them. Both answer the DMS config (`apiBaseUrl`, `clientBaseUrl`).
A client address (a rate limit, an anonymous visitor) comes from `await getClientIp(context)`
(`/client-ip`), never from `X-Forwarded-For` read by hand: it follows the DMS's
`auth.trustedProxies`, so the operator declares the proxies once.
A route you write for a `periodScope` widget reads its period with `@Period() period: PeriodRequest`
(`/period-request`), never `from` / `to` / `preset` read by hand: it gets the windows the
selector resolved in the browser's zone, and a malformed period answers 400.

## Audit trail — every write is recorded, you add events and values

The DMS records every write a request, a cron or an automation step makes to a module's table,
with the member, agent or system as actor and the changed fields, and no value unless the table's
`TableView` sets `audit: { fields: [...], outsideWrites: true }`, which costs one extra read per
write that names its rows, two for an update. A `TableView`'s own routes (`new`, `edit`, `delete`, `archive`, `restore`) record theirs
once, with the values the `audit` option opts in. A secret, hashed, encrypted or `hiddenFromAi`
field is never recorded. A route no DMS guard authenticates records nothing, and neither does work
no request, cron or automation started. A write inside an automation module step is recorded as its
procedure and run with no wrapper. Wrap a cron in `runAsCron(name, work)`, and work an automation
queues and runs later outside a step, or a step's `recordBusinessEvent` call, in
`runAsAutomation({ procedureId, runId }, work)`, both from `@antelopejs/interface-dms/audit-trail`.
Mark a table the module keeps for itself (a queue, a cache, a counter) with
`@ExcludeFromAuditTrail()` from the same path, and none of its writes outside a `TableView` are
recorded.

Call `recordBusinessEvent({ table, recordId, name })` for an event that is not a write (an
invoice sent). Call `RecordAuditEvent` with the actor and origin of `currentAuditSource()` only to
add the values of a write its table did not opt in to, leaving out any secret field. Fields, values,
`outsideWrites` and the `RecordAuditEvent` example: `https://dms.antelopejs.com/docs/auth-and-tenancy/audit-trail`.

## Navigation & access — module pages are owner-only

Three constraints are enforced at registration: a page's `category` must **descend from the
module root** (nest under what `RegisterModule` returned, or rely on `defaultCategory`),
module pages cannot use the Settings category, and the module must exist before a page names
it. Pages resolve at `/modules/<moduleId>/<urlSlug>`; entering the module lands on
`landingPage` if set, else the first page of its menu — `/modules/<id>` itself redirects there (server
redirect, query and hash kept), so never register a hidden page to forward it. `store` is not a
module id to take: `/modules/store` is the DMS's module store. Access is **owner-only by design**: the
Modules group is visible to the platform owner alone (the user flagged `owner`), and the
`modules.<moduleId>.…` permission ids are module-scoped — never grantable through Roles. On a
SaaS deployment that means you, the maker, not your customers; a screen for end users belongs
in a **project** page instead.

## Build, verify, reload

- `pnpm build` compiles `src/` only (`tsc`) — Vue template/compile errors surface only in the
  running frontend. When a change doesn't show — or `RegisterModule` throws "already
  registered" on rebuild — **full-restart via the dms-project skill** (its pitfalls also cover
  stubbornly stale `~/.antelopejs/dms-frontend` workspaces).

## Scaffolding (no DMS-specific generator)

`ajs module init <path>` scaffolds a **generic** AntelopeJS module shell; nothing generates the
DMS shape (a companion interface package, `frontend-vue/`, `Dms<Name>` prefix, i18n keys) — follow the
checklist in [REFERENCE.md](REFERENCE.md), and keep the repo conventions (**dms**:
pnpm only, `_id` rows, no `switch`/`case`, TSDoc-only comments).
