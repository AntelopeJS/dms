# dms-project — reference

Deep material for [SKILL.md](SKILL.md): the DMS's optional infrastructure and config details, and
the map of what a project registers.

## Infrastructure modules & config details

The DMS's `data-api` interface is standalone (self-hosts — no module to load), and `redis` is an
*optional* dependency: add `@antelopejs/redis` only when you need it (the project template runs
without it). Add a file-storage module (e.g. `@antelopejs/file-storage-local`) and an email module
(e.g. `@antelopejs/nodemailer`) when you use File/Image fields, invites, or email validation — the
project template loads both. Table decorators come from the `@antelopejs/interface-database-decorators`
**library** — no module entry. The database module must implement `@antelopejs/interface-database` 0.5:
`@antelopejs/mongodb` ≥ 1.11.0, `@antelopejs/postgres` ≥ 0.5.0, `@antelopejs/sql` ≥ 0.3.0 or
`@antelopejs/rethinkdb` ≥ 1.11.0.
A query runs only through `.run()`.
Put secrets/per-deploy values in `envOverrides` (a framework feature); per-environment deltas in
`environments` (`ajs project dev -e STAGING`).

## What you register (delegates to the other skills)

| Task | Skill / doc |
| --- | --- |
| Pages, TableViews, the component builders | **dms-pages** (`https://dms.antelopejs.com/docs/building/pages-and-components`, `https://dms.antelopejs.com/docs/components/overview`) |
| Auth on pages/routes, permissions, tenants | **dms-auth** (`https://dms.antelopejs.com/docs/auth-and-tenancy/protect-routes`, `auth-and-permissions`, `multi-tenant`) |
| Hooks, realtime, notifications, e-mails, request helpers, automation nodes | `https://dms.antelopejs.com/docs/backend-services/hooks`, `realtime`, `notifications`, `emails`, `request-helpers`, `automation-nodes` |
| Exports, imports, export jobs | `https://dms.antelopejs.com/docs/data/exports` |
| Custom Vue in your `frontend-vue/` module | `https://dms.antelopejs.com/docs/frontend/frontend-modules`, `https://dms.antelopejs.com/docs/extending-the-dashboard/custom-component` |
