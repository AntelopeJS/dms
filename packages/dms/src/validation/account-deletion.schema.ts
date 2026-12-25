import * as z from "zod";
import { MAX_EMAIL_LENGTH, currentPasswordSchema } from "./current-password";

/**
 * Body of "Delete my account": the current password (absent only for an
 * account that signs in with a provider and never set one) and the account's
 * e-mail, typed again.
 */
export const accountDeletionSchema = z.object({
  password: currentPasswordSchema.optional(),
  confirmation: z.string().min(1).max(MAX_EMAIL_LENGTH),
});
