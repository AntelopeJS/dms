import { z } from "zod";
import type {
  FieldCondition,
  FieldConditionBound,
  FieldConditionTests,
} from "../../component-options/form-field";
import { opaqueOption } from "../block-registry";
import { differenceOrNaN } from "./field-condition";

const bound = z.custom<FieldConditionBound>(
  (value) => differenceOrNaN(value, value) === 0,
  "must be a number or a date",
);
const flag = z.literal(true, "must be true");

const TESTS = {
  in: z.array(z.unknown()).min(1, "must list at least one value"),
  greater: bound,
  atLeast: bound,
  less: bound,
  atMost: bound,
  empty: flag,
  filled: flag,
} satisfies Record<keyof FieldConditionTests, z.ZodType>;

const nested: z.ZodType = z.lazy(() => wellFormedCondition);
const nestedList = z
  .array(nested)
  .min(1, "must combine at least one condition");

const OPERATORS = { ...TESTS, all: nestedList, any: nestedList, not: nested };
const OPERATOR_NAMES = Object.keys(OPERATORS).join(", ");

const wellFormedCondition = z
  .strictObject({ field: z.string(), ...OPERATORS })
  .partial()
  .superRefine(({ field, ...operators }, context) => {
    const [first, ...others] = Object.entries(operators);
    if (first?.[1] === undefined || others.length > 0) {
      context.addIssue(`must hold exactly one of ${OPERATOR_NAMES}`);
      return;
    }
    const [operator] = first;
    const isTest = Object.hasOwn(TESTS, operator);
    if (isTest && field === undefined) {
      context.addIssue(`must name the field "${operator}" tests`);
    }
    if (!isTest && field !== undefined) {
      context.addIssue(`must name no field beside "${operator}"`);
    }
  });

/** @internal */
export const FieldConditionSchema: z.ZodType<FieldCondition, FieldCondition> =
  opaqueOption<FieldCondition>().superRefine((condition, context) => {
    const { error } = wellFormedCondition.safeParse(condition);
    for (const { path, message } of error?.issues ?? []) {
      context.addIssue({ code: "custom", path, message });
    }
  });
