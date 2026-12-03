import { z } from "zod";

/** A mockup name or a page id. */
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** A page id, unique within its spec. */
export const pageIdSchema = z.string().regex(SLUG_PATTERN);
