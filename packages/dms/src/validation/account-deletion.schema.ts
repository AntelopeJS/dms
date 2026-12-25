import * as z from "zod";
import { MAX_EMAIL_LENGTH, currentPasswordSchema } from "./current-password";
import { identityProofSchema } from "./security.schema";

/**
 * Body of "Delete my account": the current password (absent only for an
 * account that signs in with a provider and never set one, which gives a code
 * instead) and the account's e-mail, typed again.
 */
export const accountDeletionSchema = z.object({
  password: currentPasswordSchema.optional(),
  code: identityProofSchema.shape.code,
  confirmation: z.string().min(1).max(MAX_EMAIL_LENGTH),
});
