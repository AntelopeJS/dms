---
name: dms-auth
description: Wires authentication and RBAC permissions on the AntelopeJS DMS. Use when protecting a route with @AuthUser / @AuthUserWithPermission, gating a page via its PageController options, registering permissions, or working with the user, role, and tenant models under @antelopejs/interface-dms/auth and @antelopejs/interface-dms.
icon: i-ph-lock-key
category: security
tags: [auth, permissions, rbac, users, roles, tenants]
---

# Auth & permissions

Authentication answers "who is calling"; permissions answer "may they see or do this". Depth:
`https://dms.antelopejs.com/docs/auth-and-tenancy/protect-routes` (guards, other credentials),
`https://dms.antelopejs.com/docs/auth-and-tenancy/auth-and-permissions` (pages, roles, gates) and
`https://dms.antelopejs.com/docs/auth-and-tenancy/authentication` (sign-in, 2FA, recovery; `login-providers`,
`sessions`, `users` and `invites` sit beside it). The surface is
split across `@antelopejs/interface-dms/auth` (identity decorators),
`@antelopejs/interface-dms/guards` (permission & tenant guards), and `@antelopejs/interface-dms/permissions`
(permission registry).

## Protecting routes

Auth is applied with **parameter decorators** on controller route methods — each injects the
resolved user (or rejects if the requirement fails):

```ts
import { Controller, Get } from "@antelopejs/interface-api";
import { AuthUser, IfAuthUser } from "@antelopejs/interface-dms/auth";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { User } from "@antelopejs/interface-dms/auth/db";

export class ThingController extends Controller("/api/things") {
  @Get("")
  async list(@AuthUser() user: User) { /* requires a logged-in user, else 401 */ }

  @Get("/public")
  async maybe(@IfAuthUser() user: User | undefined) { /* optional: undefined if anonymous */ }

  @Get("/admin")
  async admin(@AuthUserWithPermission(SomePageController) user: User) { /* requires permission, else 403 */ }
}
```

From `@antelopejs/interface-dms/auth`: `@AuthUser()` (require login), `@IfAuthUser()` (optional), `@AuthRawUser()`,
`@AuthOwnerOnly()` (platform owner only). From `dms/guards`: `@AuthUserWithPermission(target)`
(permission tied to a page/component), `@AuthTenantOwner()`, `@AuthTenantMember()`.

**`@IfAuthUser()` does not 401 on an expired token** — it silently treats the caller as
anonymous and returns a normal 200. If a page must hard-fail for expired sessions (so a
refresh interceptor fires), use `@AuthUser()` and give anonymous-allowed paths their own
route. This optional-auth-returns-200 behavior has caused a real token-refresh bug.

## Protecting pages

A page's auth comes from its `PageController` options (see **dms-pages**): `publicAccess:
true` (no auth), `authOnly: true` (login only), `memberAccess: true` (every signed-in member
holds the page, its components and actions without a role grant), default (login **and** the auto-derived page
permission), `permission: …` (a specific `Partial<Permission> | Action`),
`noComponentPermissions: true` (skip per-component permission derivation), `ownerOnly: true`
(platform owner only, as a module page: never grantable, absent from Roles). A route you declare
under a page controller **inherits** the page's auth: only add finer checks (ownership, a specific
permission). A method you add to a `DataController` inherits nothing: guard it yourself.

## What DMS guards and what you guard

An unguarded route is open on purpose: DMS never adds a guard you did not ask for. Know which entry points it covers.

**Guarded automatically** (login plus the page permission, per the page options above):

- the `TableViewRoutes.*` routes of a `TableView`
- the page layout route
- custom routes declared under a page controller, which inherit the page permission

**You guard** with `@AuthUserWithPermission(...)`, `@AuthTenantMember()` or `@AuthTenantOwner()` on the handler.
`@AuthUser()` checks no membership: a person removed from the workspace passes it until their access token expires.

- a `Form`'s `submitUrl`
- the `fetchUrl` of a `Chart`, `KpiCard`, `Grid` or `CustomComponent`
- the targets of a row action, a bulk action and a button
- custom `Controller` routes
- `DefaultRoutes`
- custom `DataController` methods

A `permission` option on an action only **hides** it in the UI. The route it calls stays open until its handler carries the guard.

Tenant data needs `@TenantScopedModel` **and** a guard. The scoped model refuses nobody: without a guard, a visitor
reads the rows of the `default` workspace. A plain `@Model` on a table of the tenant schema reads and writes rows that
belong to no workspace.

## Permissions & RBAC

Permissions are **hierarchical and auto-derived** from the page → component → action tree.
A component's permission id is the page's **`fullId`** (category chain + page id) followed by
the component key, then the action (e.g. `pages.recipes.submit-recipe.form.delete`), registered
automatically when the page loads. The roles editor titles each one with the component's metadata: DMS blocks set
their own, and a `CustomComponent` needs `.meta({ name, description, icon })` with `$` keys (see
**dms-best-practices**); its optional `level` and `madeOf` file it in the mockup's Design system tab. Users hold roles; roles hold granted permission ids; the
platform **owner** holds everything. **Module pages are special**: prefixed
`modules.<moduleId>.…`, never grantable in the Roles tree, owner-only regardless of grants.

To contribute a standalone permission, register it in `construct`:

```ts
import { RegisterPermission } from "@antelopejs/interface-dms/permissions";

RegisterPermission("cookbook.edit", {
  id: "cookbook.edit",
  title: "$dms_cookbook.perm.edit",   // i18n key — add to every locale file
  icon: "i-ph-pencil",
  defaultGranted: false,
  // dependencies: ["cookbook.view"],  // enforced by HasPermission; granted with it by the roles editor and on save
});
```

Then gate with `@AuthUserWithPermission(...)` or the page/component permission options. To
check imperatively, use `dms/permissions`: `GetEffectiveUserPermissions`, `HasPermission`,
`GetPermission` / `GetPermissions` (`GetUserPermissions` for the base set). Two extension
points reshape the model: `RegisterPermissionsResolver` (`dms/permissions-resolver`) rewrites
a user's effective set (the role preview also runs it, with `context.preview` set on the
resolver's fourth argument and the viewer's user id: shape the set as for an ordinary
member there, never from the viewer's standing), and `RegisterTenantAccessGate` (`dms/tenant-access`, checked via
`CheckTenantAccess` / `AssertTenantAccess`) can block a whole tenant. The `dms/guards`
decorators also run the tenant access gate; routes that must stay reachable for a denied
tenant (billing, recovery) opt out with `@AuthTenantOwner({ bypassTenantAccessGate: true })`.

## Users, roles, tenants

Models are exposed as interfaces: `UserModel` and `SessionModel` under
`@antelopejs/interface-dms/auth/db` (the `User` entity type — what `@AuthUser()` resolves to — lives
there too); `RoleModel`, `UserInviteModel`, `TenantModel`, `TenantMemberModel` under
`@antelopejs/interface-dms/db`. Tenant lifecycle events are observable through the DMS hooks — see
`https://dms.antelopejs.com/docs/backend-services/hooks`.

The DMS is **multi-tenant by default** (single-tenant apps live in the `default` tenant).
Primitives, covered in `https://dms.antelopejs.com/docs/auth-and-tenancy/multi-tenant`: `@TenantScopedModel`
(`dms/tenant-scoped-model`) scopes a model to the request's tenant, `getRequestTenantId`
(`dms/request-tenant`) reads it (the verified credential's tenant, `default` without one), `applyTenantOwnership`
(`dms/tenant-ownership`) upserts a user's tenant membership (roles + owner flag),
`inviteUserToTenant` (`dms/invites`, expiry `INVITE_EXPIRY_DAYS`), and `CROSS_INSTANCE`
(`@antelopejs/interface-database`) for cross-tenant queries. Creation, export, deletion and a pause of
the writes: `https://dms.antelopejs.com/docs/auth-and-tenancy/tenant-lifecycle`. Stripe billing, public
registration and plans that gate permissions: `https://dms.antelopejs.com/docs/modules/saas/introduction`.
