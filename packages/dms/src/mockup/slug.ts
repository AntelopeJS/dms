import { z } from "zod";

/** A mockup name or a page id. */
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** A page id, unique within its spec. */
export const pageIdSchema = z.string().regex(SLUG_PATTERN);

/** The id of a page the mockup draws without holding it: a full page id (`settings.workspace.members`, `saas.billing`), a generated form page (`orders.table-0.create`) or the settings root (`~settings`). */
export const PAGE_REF_PATTERN = /^[a-z0-9~][a-z0-9._~-]{0,127}$/;

/** A page id of the spec, or the ref of a page the mockup draws without holding it. */
export const pageRefSchema = z.string().regex(PAGE_REF_PATTERN);

/** Whether `id` can only be the ref of a page the spec does not hold: no spec page id has a `.` or a `~`. */
export function isHeldOutsideSpec(id: string): boolean {
  return PAGE_REF_PATTERN.test(id) && !SLUG_PATTERN.test(id);
}
