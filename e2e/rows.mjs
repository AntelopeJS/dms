import { arrayOf, isBoolean, isNumber, isRecord, isString, objectOf } from "../packages/dms/e2e/json.mjs";

export { isNumber, isRecord };

/**
 * The rows the journeys read from the data API's list answers: only the
 * fields a journey looks at.
 *
 * @typedef {{ _id: string, email: string, name?: string, isTenantOwner?: boolean, roleIds?: { _id: string }[] }} MemberRow
 * @typedef {{ _id: string, email: string, asTenantOwner?: boolean, roles_ids?: { _id: string }[] }} InviteRow
 * @typedef {{ _id: string, name: string, permissions?: string[] }} RoleRow
 * @typedef {{ _id: string, name: string, email: string }} UserRow
 * @typedef {{ _id: string, inviteCount?: number, memberCount?: number }} RoleOverviewRow
 * @typedef {{ _id: string, isArchived?: boolean }} TaskRow
 * @typedef {{ id: string, state?: string, title?: string, latestVersion?: string, compatible?: boolean, frontendRequirement?: unknown }} StoreModule
 * @typedef {{ icon?: string, linkTo?: string, isRead?: boolean }} NotificationRow
 */

/**
 * @param {Record<string, unknown>} record
 * @param {string} key
 * @returns {unknown} The field the record itself holds, never one it inherits
 */
function own(record, key) {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

const hasId = objectOf({ _id: isString });

/** @type {(value: unknown) => value is MemberRow} */
export const isMemberRow = objectOf(
  { _id: isString, email: isString },
  { name: isString, isTenantOwner: isBoolean, roleIds: arrayOf(hasId) },
);

/** @type {(value: unknown) => value is InviteRow} */
export const isInviteRow = objectOf(
  { _id: isString, email: isString },
  { asTenantOwner: isBoolean, roles_ids: arrayOf(hasId) },
);

/** @type {(value: unknown) => value is RoleRow} */
export const isRoleRow = objectOf({ _id: isString, name: isString }, { permissions: arrayOf(isString) });

/** @type {(value: unknown) => value is UserRow} */
export const isUserRow = objectOf({ _id: isString, name: isString, email: isString });

/** @type {(value: unknown) => value is TaskRow} */
export const isTaskRow = objectOf({ _id: isString }, { isArchived: isBoolean });

/** @type {(value: unknown) => value is RoleOverviewRow} */
export const isRoleOverviewRow = objectOf({ _id: isString }, { inviteCount: isNumber, memberCount: isNumber });

/** @type {(value: unknown) => value is StoreModule} */
export const isStoreModule = objectOf(
  { id: isString },
  { state: isString, title: isString, latestVersion: isString, compatible: isBoolean },
);

/**
 * Whether the store lets the owner install the module: its latest release
 * exists, fits this runtime's interface and frontend, and the module is not
 * installed yet. Whether a published release fits depends on the registry, so
 * a journey asks the listing rather than assuming a module by name.
 *
 * @param {StoreModule} entry
 * @returns {boolean}
 */
export function isInstallable(entry) {
  return (
    entry.state === "available" &&
    entry.latestVersion !== undefined &&
    entry.compatible === true &&
    own(entry, "frontendRequirement") === undefined
  );
}

/** @type {(value: unknown) => value is NotificationRow} */
export const isNotificationRow = objectOf({}, { icon: isString, linkTo: isString, isRead: isBoolean });

/**
 * @param {unknown} body The answer's body
 * @param {string} key The field that holds the list
 * @returns {unknown[]} The list; an answer without one, as an error answer is, is refused, so no check takes it for an empty list
 */
function itemsIn(body, key) {
  const list = isRecord(body) ? own(body, key) : undefined;
  if (!Array.isArray(list)) throw new Error(`${key} is not a list in ${JSON.stringify(body)?.slice(0, 300)}`);
  return list;
}

/**
 * The rows a list answer holds under `key`. An answer with no such list, or
 * with a malformed one, is refused, so a journey never reads from a body it
 * did not expect.
 *
 * @template T
 * @param {unknown} body The answer's body
 * @param {string} key The field that holds the list
 * @param {(row: unknown) => row is T} isRow Whether an item is a row
 * @returns {T[]} The rows
 */
export function listIn(body, key, isRow) {
  return itemsIn(body, key).map((item, index) => {
    if (!isRow(item)) throw new Error(`${key}[${index}] is not the row the journey reads`);
    return item;
  });
}

/**
 * @template T
 * @param {unknown} body The answer's body
 * @param {(row: unknown) => row is T} isRow Whether an item is a row
 * @returns {T[]} The rows of a data API list answer, under `results`
 */
export function listOf(body, isRow) {
  return listIn(body, "results", isRow);
}

/**
 * @param {unknown} body The answer's body
 * @param {string} key
 * @returns {string | undefined} The string field, `undefined` when the body holds none
 */
export function stringIn(body, key) {
  const value = isRecord(body) ? own(body, key) : undefined;
  if (value === undefined || value === null) return undefined;
  if (!isString(value)) throw new Error(`${key} is not a string`);
  return value;
}

/**
 * @param {unknown} body The answer's body
 * @param {string} key
 * @returns {string} The string field; an answer without it is refused
 */
export function requiredStringIn(body, key) {
  const value = stringIn(body, key);
  if (value === undefined) throw new Error(`${key} is missing`);
  return value;
}

/**
 * @param {unknown} body The answer's body
 * @param {string} key
 * @returns {number | undefined} The number field, `undefined` when the body holds none
 */
export function numberIn(body, key) {
  const value = isRecord(body) ? own(body, key) : undefined;
  if (value === undefined || value === null) return undefined;
  if (!isNumber(value)) throw new Error(`${key} is not a number`);
  return value;
}

/**
 * @param {unknown} body The answer's body
 * @param {string} key
 * @returns {string[]} The list of strings under `key`; an answer without one is refused
 */
export function stringsIn(body, key) {
  return listIn(body, key, isString);
}

/**
 * @template T
 * @param {unknown} body The answer's body
 * @param {(row: unknown) => row is T} isRow Whether an item is a row
 * @returns {T[]} The rows of an answer that is itself a list; any other answer holds none
 */
export function rowsOf(body, isRow) {
  return Array.isArray(body) ? listIn({ "": body }, "", isRow) : [];
}

/**
 * @param {unknown} body The answer's body
 * @param {string} key
 * @returns {boolean | undefined} The boolean field, `undefined` when the body holds none
 */
export function booleanIn(body, key) {
  const value = isRecord(body) ? own(body, key) : undefined;
  if (value === undefined || value === null) return undefined;
  if (!isBoolean(value)) throw new Error(`${key} is not a boolean`);
  return value;
}
