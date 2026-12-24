import { isNull, isObject, isString } from "../../utils/internal/type-check";

/**
 * Error with a message property
 */
export interface ErrorWithMessage {
  message: string;
}

/**
 * Type guard to check if an error has a message. Any object with a text
 * `message` passes, not only an `Error`.
 */
export function isErrorWithMessage(error: unknown): error is ErrorWithMessage {
  return (
    isObject(error) &&
    !isNull(error) &&
    "message" in error &&
    isString(error.message)
  );
}

/**
 * Get error message from unknown error: its `message` when that is a text, else
 * `"Unknown error"`, even for a thrown text.
 */
export function getErrorMessage(error: unknown): string {
  if (isErrorWithMessage(error)) {
    return error.message;
  }
  return "Unknown error";
}
