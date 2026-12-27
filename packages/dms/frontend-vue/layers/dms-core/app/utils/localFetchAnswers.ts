import type { JsonValue } from "../types/json";
import type { HTTP_NOT_FOUND } from "./http-status";
import { isString } from "./type-check";

/** A GET `$authFetch` is about to send: its path, and every query parameter, whether the URL or the options hold it. */
export interface LocalFetchRequest {
  path: string;
  query: URLSearchParams;
}

/** What answers a GET with no request: the data, the refusal the server would have sent, or none ever, which holds the read loading. */
export type LocalFetchAnswer =
  | { data: JsonValue }
  | { status: typeof HTTP_NOT_FOUND; message: string }
  | { isPending: true };

/** Answers a GET from what the page already holds; undefined leaves it to the network. */
export type LocalFetchAnswerer = (
  request: LocalFetchRequest,
) => LocalFetchAnswer | undefined;

/** A value of a query option: a list repeats its key, an object is sent as JSON. */
type QueryValue = JsonValue | undefined;
type QueryOption = Record<string, QueryValue>;

/** The part of a fetch's options that decides whether a GET can be answered locally. */
interface LocalFetchOptions {
  method?: string;
  body?: BodyInit | object | null;
  query?: QueryOption;
  params?: QueryOption;
  responseType?: string;
}

/** The base the path of a relative request is read against. */
const REQUEST_BASE = "http://local.invalid";

/** The failure of a request answered locally with a refusal: what ofetch's `FetchError` carries, so blocks read it as they read the server's. */
export class LocalFetchError extends Error {
  readonly status: number;
  readonly statusCode: number;
  readonly data: { message: string };
  readonly response: { status: number; _data: { message: string } };

  constructor(status: number, message: string) {
    super(message);
    this.name = "FetchError";
    this.status = status;
    this.statusCode = status;
    this.data = { message };
    this.response = { status, _data: { message } };
  }
}

let answerer: LocalFetchAnswerer | undefined;

/** What a page may refuse of the requests `$authFetch` is about to send: one whose method `refuse` throws for fails with it. */
export interface FetchGate {
  refuse?: (method: string) => void;
}

export const fetchGate: FetchGate = {};

/** Installs the answerer every `$authFetch` GET asks first; undefined removes it. */
export function setLocalFetchAnswerer(
  next: LocalFetchAnswerer | undefined,
): void {
  answerer = next;
}

/** An item of a list value, as ufo writes it: text as it is, anything else as JSON. */
function itemText(item: QueryValue): string {
  return isString(item) ? item : (JSON.stringify(item) ?? "undefined");
}

/**
 * The values `$fetch` sends for the query option `value`, as ufo's
 * `stringifyQuery` writes them: none for `undefined` or an empty list, one
 * for each item of a list, an empty one for `null` and for empty text, the
 * text itself for text, and JSON for a number, a boolean or an object.
 */
function valuesOf(value: QueryValue): string[] {
  if (value === undefined) return [];
  if (Array.isArray(value)) return value.map(itemText);
  if (value === null || value === "") return [""];
  return [itemText(value)];
}

/**
 * Puts the query options into `params` as `$fetch` merges them into the URL's
 * own query: an option replaces every parameter of its name, and an option
 * that is `undefined` removes it.
 */
function addQuery(params: URLSearchParams, query: QueryOption): void {
  for (const [key, value] of Object.entries(query)) {
    params.delete(key);
    for (const text of valuesOf(value)) params.append(key, text);
  }
}

/** The GET `request` and `options` describe, or undefined for a request only the network can answer. */
function readGet(
  request: string | Request,
  options: LocalFetchOptions | undefined,
): LocalFetchRequest | undefined {
  const method = (options?.method ?? "GET").toUpperCase();
  const isJson =
    options?.responseType === undefined || options.responseType === "json";
  if (!isString(request) || method !== "GET" || !isJson) return undefined;
  if (options?.body !== undefined && options.body !== null) return undefined;
  const url = new URL(request, REQUEST_BASE);
  addQuery(url.searchParams, { ...options?.params, ...options?.query });
  return { path: url.pathname, query: url.searchParams };
}

/**
 * The answer of the installed answerer to the GET `request` and `options`
 * describe, as the promise `$authFetch` returns; undefined when none is
 * installed, the request is no plain GET, or the answerer leaves it to the
 * network.
 */
export function answerFetchLocally(
  request: string | Request,
  options: LocalFetchOptions | undefined,
): Promise<JsonValue> | undefined {
  if (!answerer) return undefined;
  const get = readGet(request, options);
  const answer = get && answerer(get);
  if (!answer) return undefined;
  if ("isPending" in answer) return new Promise<JsonValue>(() => undefined);
  return "data" in answer
    ? Promise.resolve(answer.data)
    : Promise.reject(new LocalFetchError(answer.status, answer.message));
}
