import { expect, it } from "vitest";
import { z } from "zod";
import { emailError } from "../layers/dms-auth/app/build/composables/useAuthFieldRules";

const INVALID = "$dms.field_errors.invalid_email";
const REQUIRED = "$dms.field_errors.required";

/** The verdicts the sign-in pages share with every other form, which checks an address with zod. */
const ADDRESSES: ReadonlyArray<
  readonly [address: string | undefined, message: string | undefined]
> = [
  ["ada@example.com", undefined],
  ["ADA@EXAMPLE.CO.UK", undefined],
  ["o'neil+dms_1-x@mail-1.example.io", undefined],
  ["'@example.com", INVALID],
  ["ada.@example.com", INVALID],
  [".ada@example.com", INVALID],
  ["ada..b@example.com", INVALID],
  ["ada@example", INVALID],
  ["ada@example.c", INVALID],
  ["ada@example.c0m", INVALID],
  ["ada@-example.com", INVALID],
  ["ada@exam_ple.com", INVALID],
  ["ada@@example.com", INVALID],
  ["adé@example.com", INVALID],
  ["ada@example.Kom", INVALID],
  [" ada@example.com", INVALID],
  ["ada@example.com\n", INVALID],
  ["ada", INVALID],
  ["", REQUIRED],
  [" ", REQUIRED],
  [undefined, REQUIRED],
];

it.each(ADDRESSES)(
  "answers for %j what zod's email rule does (fails when the sign-in pages accept an address other forms refuse, or the reverse)",
  (address, message) => {
    expect(emailError(address)).toBe(message);
    expect(z.string().email().safeParse(address).success).toBe(
      message === undefined,
    );
  },
);
