/**
 * A page's unique route string, e.g. `/settings/profile`: the slug of its
 * category joined with the page's own `urlSlug`, which defaults to the page id.
 * A page `revenue` under the root `pages` is `/revenue`.
 */
export type PageRef = string;

/**
 * A block's address within a page: `<pageRef>#<name>[/<childId>...]`,
 * e.g. `/dashboard#kpis/row/revenue`. `<name>` is the static class member that
 * declares the top-level block, and each `<childId>` the id of a `.child()`.
 */
export type BlockPath = string;

/**
 * A category's stable id/slug: its parent's ref and its own id joined with a
 * dot, e.g. `pages.reports`. The built-in roots are `pages`, `modules` and
 * `settings`, and a module's root is `modules.<moduleId>`. A sidebar section
 * made with `CreateCategory` is a root too, and its ref is its name.
 */
export type CategoryRef = string;
