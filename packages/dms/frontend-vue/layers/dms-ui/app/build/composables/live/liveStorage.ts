import {
  readLocalStorage,
  removeLocalStorage,
  writeLocalStorage,
} from "../../utils/browserStorage";

const STORAGE_KEY_PREFIX = "dms.live.paused:";
const REMEMBER_KEY_PREFIX = "key:";
const PAUSED_VALUE = "1";

/**
 * The storage key of a page's Live / Pause choice: its `live.rememberKey` when it
 * shares one, its own id else.
 *
 * @internal
 */
export function liveStorageKey(pageId: string, rememberKey?: string): string {
  return (
    STORAGE_KEY_PREFIX +
    (rememberKey ? REMEMBER_KEY_PREFIX + rememberKey : pageId)
  );
}

/** @internal */
export function readStoredPause(key: string): boolean {
  return readLocalStorage(key) === PAUSED_VALUE;
}

/**
 * Keeps a page's Live / Pause choice in this browser. Answers whether the
 * storage took it: `false` on the server or when the storage refuses it, which
 * loses only the kept choice.
 *
 * @internal
 */
export function storePause(key: string, isPaused: boolean): boolean {
  return isPaused
    ? writeLocalStorage(key, PAUSED_VALUE)
    : removeLocalStorage(key);
}
