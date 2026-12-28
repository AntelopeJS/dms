import type {
  User,
  UserDateFormat,
  UserTimeFormat,
  UserWeekStart,
} from "@antelopejs/interface-dms/auth/db";
import {
  isNull,
  isObject,
} from "@antelopejs/interface-dms/utils/internal/type-check";
import { z } from "zod";
import {
  type RegionalPreferencesInput,
  regionalPreferencesSchema,
} from "../../../validation";

/**
 * How the Language & region form shows a regional preference left unset:
 * the API stores it as null.
 */
export const AUTOMATIC_PREFERENCE = "auto";

/** The language and regional preferences stored on a user; null is automatic. */
export interface RegionalPreferences {
  language: string | null;
  timeZone: string | null;
  weekStart: UserWeekStart | null;
  timeFormat: UserTimeFormat | null;
  dateFormat: UserDateFormat | null;
}

type RegionalChanges = Partial<Pick<User, keyof RegionalPreferences>>;

type RegionalKey = Exclude<keyof RegionalPreferences, "language">;

const REGIONAL_KEYS: RegionalKey[] = [
  "timeZone",
  "weekStart",
  "timeFormat",
  "dateFormat",
];

function assignPreference<K extends RegionalKey>(
  target: Pick<RegionalChanges, RegionalKey>,
  key: K,
  value: RegionalPreferences[K] | undefined,
): void {
  if (value !== undefined) target[key] = value;
}

/**
 * Puts the submitted preferences on `target`, leaving the ones the body does
 * not name untouched.
 *
 * @param target The changes to save on an account, or the account itself
 * @param input Validated body of the Language & region page
 */
export function applyRegionalPreferences(
  target: RegionalChanges,
  input: RegionalPreferencesInput,
): void {
  if (input.language) target.language = input.language;
  for (const key of REGIONAL_KEYS) assignPreference(target, key, input[key]);
}

/** The preferences of `user`, unset ones as null. */
export function readRegionalPreferences(user: User): RegionalPreferences {
  return {
    language: user.language || null,
    timeZone: user.timeZone ?? null,
    weekStart: user.weekStart ?? null,
    timeFormat: user.timeFormat ?? null,
    dateFormat: user.dateFormat ?? null,
  };
}

/** The preferences as the Language & region form shows them. */
export interface RegionFormValues {
  language: string | null;
  timeZone: string;
  weekStart: string;
  timeFormat: string;
  dateFormat: string;
}

function toFormValue(value: string | number | null): string {
  return value === null ? AUTOMATIC_PREFERENCE : String(value);
}

/**
 * The preferences as the Language & region form shows them: each regional
 * one as the text of its select option, "Automatic" when unset.
 */
export function toRegionFormValues(
  preferences: RegionalPreferences,
): RegionFormValues {
  return {
    language: preferences.language,
    timeZone: toFormValue(preferences.timeZone),
    weekStart: toFormValue(preferences.weekStart),
    timeFormat: toFormValue(preferences.timeFormat),
    dateFormat: toFormValue(preferences.dateFormat),
  };
}

function isFieldBag(body: unknown): body is Record<string, unknown> {
  return isObject(body) && !isNull(body);
}

/**
 * A body of the Language & region form as the API takes it: "Automatic"
 * becomes null and the text of a day, as {@link toRegionFormValues} writes it,
 * a number. Anything else is left for {@link regionalPreferencesSchema} to
 * judge.
 */
export const regionFormSchema = z.preprocess((body) => {
  if (!isFieldBag(body)) return body;
  const values = { ...body };
  for (const key of REGIONAL_KEYS) {
    if (values[key] === AUTOMATIC_PREFERENCE) values[key] = null;
  }

  const weekStart = Number(values.weekStart);
  if (values.weekStart === String(weekStart)) values.weekStart = weekStart;
  return values;
}, regionalPreferencesSchema);
