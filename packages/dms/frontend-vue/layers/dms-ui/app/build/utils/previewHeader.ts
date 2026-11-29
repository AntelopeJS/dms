import { ButtonVariant } from "../../../../dms-core/app/types/button";
import { Color, type ColorValue } from "../../../../dms-core/app/types/color";
import {
  isBoolean,
  isNumber,
  isObject,
  isString,
} from "../../../../dms-core/app/utils/type-check";

type ButtonVariantValue = `${ButtonVariant}`;

const HEADER_COLORS = new Set<string>(Object.values(Color));
const HEADER_VARIANTS = new Set<string>(Object.values(ButtonVariant));

/** Whether `value` is a color a header button takes. */
export function isHeaderColor(
  value: Parameters<typeof isString>[0],
): value is ColorValue {
  return isString(value) && HEADER_COLORS.has(value);
}

/** Whether `value` is a variant a header button takes. */
export function isHeaderVariant(
  value: Parameters<typeof isString>[0],
): value is ButtonVariantValue {
  return isString(value) && HEADER_VARIANTS.has(value);
}

/** Where a header button of a mockup goes: the viewer's URL of a page of the mockup. */
export interface PreviewHeaderTarget {
  type: "page";
  url: string;
}

/** One dependent a header button's action affects, listed in its dialog. */
export interface PreviewConfirmImpact {
  icon: string;
  label: string;
  count?: number | string;
}

/** The dialog a header button of a mockup asks in before it goes: a fixed `ConfirmDialog`'s texts. */
export interface PreviewHeaderConfirm {
  title: string;
  description?: string;
  params?: Record<string, string | number>;
  icon?: string;
  color?: ColorValue;
  confirmLabel?: string;
  cancelLabel?: string;
  impact?: PreviewConfirmImpact[];
  blocked?: boolean;
  confirmText?: string;
  confirmTextCaseInsensitive?: boolean;
}

/** A button right of the page title, as the header draws it, and what pressing it does. */
export interface PreviewHeaderAction {
  label: string;
  icon?: string;
  color?: ColorValue;
  variant?: ButtonVariantValue;
  target?: PreviewHeaderTarget;
  confirm?: PreviewHeaderConfirm;
}

/** The page header the preview draws above the blocks, as the dashboard draws a page's. */
export interface PreviewHeader {
  title: string;
  icon?: string;
  description?: string;
  actions?: PreviewHeaderAction[];
}

function isRecord(
  value: Parameters<typeof isObject>[0],
): value is Record<string, unknown> {
  return isObject(value) && value !== null && !Array.isArray(value);
}

function isOptionalString(value: Parameters<typeof isString>[0]): boolean {
  return value === undefined || isString(value);
}

function isOptionalBoolean(value: Parameters<typeof isBoolean>[0]): boolean {
  return value === undefined || isBoolean(value);
}

function isHeaderTarget(value: unknown): value is PreviewHeaderTarget {
  return isRecord(value) && value.type === "page" && isString(value.url);
}

function isConfirmImpact(value: unknown): value is PreviewConfirmImpact {
  return (
    isRecord(value) &&
    isString(value.icon) &&
    isString(value.label) &&
    (value.count === undefined ||
      isString(value.count) ||
      isNumber(value.count))
  );
}

function isConfirmParams(
  value: unknown,
): value is PreviewHeaderConfirm["params"] {
  return (
    value === undefined ||
    (isRecord(value) &&
      Object.values(value).every((param) => isString(param) || isNumber(param)))
  );
}

function isHeaderConfirm(value: unknown): value is PreviewHeaderConfirm {
  return (
    isRecord(value) &&
    isString(value.title) &&
    isOptionalString(value.description) &&
    isConfirmParams(value.params) &&
    isOptionalString(value.icon) &&
    (value.color === undefined || isHeaderColor(value.color)) &&
    isOptionalString(value.confirmLabel) &&
    isOptionalString(value.cancelLabel) &&
    (value.impact === undefined ||
      (Array.isArray(value.impact) && value.impact.every(isConfirmImpact))) &&
    isOptionalBoolean(value.blocked) &&
    isOptionalString(value.confirmText) &&
    isOptionalBoolean(value.confirmTextCaseInsensitive)
  );
}

function isHeaderAction(value: unknown): value is PreviewHeaderAction {
  return (
    isRecord(value) &&
    isString(value.label) &&
    isOptionalString(value.icon) &&
    (value.color === undefined || isHeaderColor(value.color)) &&
    (value.variant === undefined || isHeaderVariant(value.variant)) &&
    (value.target === undefined || isHeaderTarget(value.target)) &&
    (value.confirm === undefined || isHeaderConfirm(value.confirm))
  );
}

/** Whether `value` is a page header a `render` may carry, every button checked. */
export function isPreviewHeader(value: unknown): value is PreviewHeader {
  return (
    isRecord(value) &&
    isString(value.title) &&
    isOptionalString(value.icon) &&
    isOptionalString(value.description) &&
    (value.actions === undefined ||
      (Array.isArray(value.actions) && value.actions.every(isHeaderAction)))
  );
}
