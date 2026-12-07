import * as z from "zod";
import {
  normalizePassword,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_PATTERN,
} from "@antelopejs/interface-dms/auth/password";

import { VALIDATION_KEYS } from "./field-refusal";

/**
 * A password chosen by its user, in its NFC form. The length is checked after
 * the normalization, which can shorten or lengthen the text.
 */
export const passwordSchema = z
  .string()
  .transform(normalizePassword)
  .pipe(
    z
      .string({ error: VALIDATION_KEYS.passwordRules })
      .min(PASSWORD_MIN_LENGTH)
      .max(PASSWORD_MAX_LENGTH)
      .regex(PASSWORD_PATTERN),
  );
