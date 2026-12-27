import * as z from "zod";
import { normalizePassword } from "@antelopejs/interface-dms/auth/password";

/** Longest typed password accepted for verification; bounds hashing work. */
const MAX_TYPED_PASSWORD_LENGTH = 1024;
/** Longest e-mail address (RFC 5321 path limit). */
export const MAX_EMAIL_LENGTH = 320;

const typedPassword = z.string().max(MAX_TYPED_PASSWORD_LENGTH);

/** The password a sign-in is tried with. */
export const signInPasswordSchema = typedPassword.transform(normalizePassword);

/** The password typed again to change something of the signed-in account. */
export const currentPasswordSchema = typedPassword
  .min(1)
  .transform(normalizePassword);
