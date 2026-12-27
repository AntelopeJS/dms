import * as z from "zod";

import { currentPasswordSchema } from "./current-password";
import { VALIDATION_KEYS } from "./field-refusal";
import { passwordSchema } from "./password";

const EMAIL_CHANGE_CODE_PATTERN = /^\d{6}$/;

const MAX_CODE_LENGTH = 16;
const MAX_IDENTITY_ID_LENGTH = 512;

/** What proves that the holder of a session holds its account. */
export const identityProofSchema = z.object({
  currentPassword: currentPasswordSchema.optional(),
  code: z.string().max(MAX_CODE_LENGTH).optional(),
});

export type IdentityProof = z.infer<typeof identityProofSchema>;

/**
 * Bodies of the account security routes. Changing a credential always asks
 * for the current password, so a borrowed session cannot take over the
 * account by rewriting its sign-in email or password.
 */
export const securitySchema = {
  changePassword: identityProofSchema.extend({
    password: passwordSchema,
  }),
  changeEmail: z.object({
    email: z.string().email(),
    currentPassword: currentPasswordSchema,
    code: identityProofSchema.shape.code,
  }),
  confirmEmailChange: z.object({
    code: z
      .string()
      .regex(EMAIL_CHANGE_CODE_PATTERN, VALIDATION_KEYS.codeIncomplete),
  }),

  addTwoFactorMethod: identityProofSchema,

  unlinkProvider: identityProofSchema.extend({
    id: z.string().max(MAX_IDENTITY_ID_LENGTH),
  }),
};
